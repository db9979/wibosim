// Termine & Briefing, Nachrichten, Ereignisse, Konjunktur und Börsenaufsicht.
import { initNpcPress } from './npcpress.js';   // Mitteilungen der Firmen im Ticker aufklappen
import { initNpcDesk } from './npcdesk.js';   // Telefonkonferenz unter der Zahlenmeldung, Frage einreichen
import { mktDocsBlock, initMktAi } from './mktai.js';   // Zentralbank, Rohstoffbericht, Bescheide (Märkte: KI-Texte)
import { S, sub, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, gl } from './ui.js';
import { newsList, gasHtml, paintGas } from './trade.js';
import { outlookHtml, ratingBadge } from './credit.js';
import { paint, lineChart, curveChart } from './charts.js';
import { esc, $, int, num, eur, chg, pct, frac, dirCls, arrow, countdown, now, when, wdDate, time, patch, player, plural, safeUrl } from './util.js';
import { newsCat, NEWS_CATS } from './newscat.js';
import { icon } from './icons.js';
import { tickerToggleHtml } from './newsticker.js';
import { logo } from './logos.js';
import { badge, logoBadge, kindChip } from './badges.js';
import { openAlerts } from './alerts.js';
import { loadEnergy, energyCached, energyHtml, paintEnergy } from './energy.js';
import { dayAxis, dayHover, dayLbl } from './days.js';
import { formerHtml } from './chronicle.js';
import { showDelisted } from './delisted.js';
import { paperHtml, initPress, loadPaper } from './press.js';
import { newsPlans, newsPlan, illHtml, resized } from './art/ill.js';   // Illustrationen zu Meldungen
import { initNewsRead } from './newsread.js';   // Lesemodus mit großem Bild
import { storyShortHtml, prospectusHtml, storyDetailsHtml } from './story.js';   // Firmengeschichte und Kurzprospekt
import { noticeOk } from './notifyprefs.js';
import { isPctAlert, alertLabel } from './pctalertcore.js';
import { polBriefHtml } from './polai.js';   // politische Lage (Team P)
import { agmSocialHtml, agmMineHtml, agmVoteAck, initAgmSocial } from './agmsocial.js';   // Vollmachten, Gegenanträge, Stimmpakte
import { openSettings } from './account.js';   // Kalender abonnieren (calsub.js)
import { fcToggleHtml, fcRowHtml, prefetchFacts } from './steckbrief.js';   // Firmen-Steckbrief in der Watchlist
import { skelHtml } from './skel.js';   // Platzhalter beim Laden
import { emptyArt } from './art.js';

const KIND = {
  earnings: ['bars', 'Quartalszahlen'], exdiv: ['euro', 'Ex-Dividende'], macro: ['chart-up', 'Konjunktur'], cb: ['bank', 'Zentralbank'],
  bill: ['parliament', 'Parlament'], law: ['doc', 'Gesetz'], auction: ['bell', 'Auktion'], season: ['flag', 'Saison'],
  corporate: ['handshake', 'Unternehmen'], election: ['ballot', 'Wahl'], agm: ['ballot', 'Hauptversammlung'], ipo: ['rocket', 'Börsengang'],
  rating: ['scales', 'Rating'], split: ['pie', 'Aktiensplit'],
  expiry: ['hourglass', 'Fälligkeit Optionsschein'],
};
let newsTab = 'news';
let idxSel = 'WIBOALL', idxDet = null;

/** Aktienindizes: Übersicht aller Indizes, Verlauf und Bestandteile des gewählten */
function indicesHtml() {
  const list = S.market?.indices ?? [];
  const d = idxDet?.id === idxSel ? idxDet : null;
  const live = list.find((x) => x.id === idxSel);
  const segName = { WIBO10: 'Leitindex: die 10 größten Werte', WIBOMID: 'die 20 nächstgrößeren Aktien', WIBOSMALL: 'alle übrigen Aktien', WIBOALL: 'alle Aktien' };
  return `<div class="scroll-x"><table class="idx-tbl"><thead><tr><th>${gl('Aktienindex')}</th><th class="idx-what">Umfasst</th><th class="num">Stand</th><th class="num">Heute</th></tr></thead><tbody>
    ${list.map((x) => `<tr${x.id === idxSel ? ' class="sel"' : ''}><td><button type="button" class="linkish" data-act="idxSel" data-id="${esc(x.id)}" aria-pressed="${x.id === idxSel}">${esc(x.name)}</button></td><td class="muted small idx-what">${esc(segName[x.id] ?? '')}</td><td class="num"><b>${num(x.value, 2)}</b></td><td class="num">${chg(x.change ?? 0)}</td></tr>`).join('')}</tbody></table></div>
    ${d ? `<h3 class="h4">${esc(d.name)} <span class="muted small">${num(live?.value ?? d.value, 2)} ${chg(live?.change ?? d.change ?? 0)}</span></h3>
      <p class="small">${esc(d.desc ?? '')}${d.nextReviewIn !== null && d.nextReviewIn !== undefined ? ` Nächste ${gl('Indexüberprüfung')} in ${int(d.nextReviewIn)} ${d.nextReviewIn === 1 ? 'Handelstag' : 'Handelstagen'}.` : ''}</p>
      <div class="chart-wrap mini"><canvas id="idxChart" role="img" aria-label="Verlauf ${esc(d.name)} (Tagesschlusskurse)"></canvas></div>
      ${(() => { const ch = (d.changes ?? []).filter((c) => d.id !== 'WIBO10' || c.w10); return ch.length ? `<p class="small muted">Letzte Wechsel: ${ch.map((c) => `${idxDate(d, c.day) ? shortY(idxDate(d, c.day)) : `Tag ${int(c.day)}`}: ${[...(c.out ? [`${esc(c.out)} von der Börse genommen`] : []), ...(c.w10 ? [`${esc(c.w10)} rückt in den WIBO-10 nach`] : []), ...(d.id === 'WIBO10' ? [] : [...c.up.map((s) => `${esc(s)} in den WIBO-Mid`), ...c.down.map((s) => `${esc(s)} in den WIBO-Small`)])].join(', ')}`).join(' · ')}</p>` : ''; })()}
      <h3 class="h4">Bestandteile (${int(d.members.length)})</h3>
      <ul class="idx-members">${d.members.map((m) => `<li><button type="button" class="linkish sym-tag" data-act="sym" data-sym="${esc(m.symbol)}">${logo(m.symbol, { size: 18 })}${esc(m.symbol)}</button><span class="muted small ellip">${esc(m.name)}</span><b class="num">${num(m.weight * 100, 1)}\u00a0%</b></li>`).join('')}</ul>`
    : skelHtml('chart', { label: 'Index wird geladen …' })}`;
}
async function loadIndex(id) {
  idxSel = id;
  try { idxDet = (await request('indexDetail', { id })).index; } catch (e) { toast(e.message, 'err'); }
  if (S.view === 'news' && newsTab === 'indices') renderNews();
}
/** Datum je Handelstag (nur wenn das Spiel in echter Zeit läuft – im Turbo-Modus bleiben Handelstage) */
const idxDate = (d, day) => (d?.dated ? d.hist?.find((x) => x.day === day)?.ts ?? null : null);
const shortY = (ts) => { const t = new Date(ts); return `${String(t.getDate()).padStart(2, '0')}.${String(t.getMonth() + 1).padStart(2, '0')}.${String(t.getFullYear()).slice(2)}`; };
function paintIndex() {
  const d = idxDet;
  if (!d || d.id !== idxSel) return;
  const pts = (d.hist ?? []).map((x) => ({ x: x.day, y: x.v, ts: x.ts }));
  // Laufender Handelstag: aktueller Stand als letzter Punkt (gespeichert wird erst zum Handelsschluss)
  const live = (S.market?.indices ?? []).find((x) => x.id === d.id)?.value;
  const today = S.market?.day ?? d.day;
  if (Number.isFinite(live) && today && (!pts.length || pts[pts.length - 1].x < today)) pts.push({ x: today, y: live, ts: now() });
  else if (Number.isFinite(live) && pts.length && pts[pts.length - 1].x === today) pts[pts.length - 1].y = live;
  const tsOf = new Map(pts.map((p) => [p.x, d.dated ? p.ts : null]));
  const last = pts.at(-1)?.x;
  const lbl = (x) => (x === last && x === today ? 'Heute' : tsOf.get(x) ? shortY(tsOf.get(x)) : `Tag ${x}`);
  paint($('#idxChart'), lineChart([{ name: d.name, points: pts }], {
    xFmt: lbl, yFmt: (v) => num(v, 0), minSpanRel: 0.01, empty: 'Verlauf entsteht mit den nächsten Handelstagen',
    xTicks: pts.length > 2 ? [pts[0].x, pts[Math.floor(pts.length / 2)].x, last] : undefined,
    endLabel: pts.length ? num(pts.at(-1).y, 2) : '',
    hoverFmt: (p) => `${tsOf.get(p.x) ? `${wdDate(tsOf.get(p.x))}${String(new Date(tsOf.get(p.x)).getFullYear()).slice(2)}` : `Tag ${p.x}`}${p.x === today ? ' (heute)' : ''}: ${num(p.y, 2)}`,
  }));
}

const kindOf = (i) => (i.kind === 'exdiv' && /Kupon/.test(i.title) ? 'coupon' : i.kind);
const kindLbl = (i) => (kindOf(i) === 'coupon' ? 'Kupon' : KIND[i.kind]?.[1] ?? i.kind);

/**
 * Termine nach Tagen gruppieren. Im Turbo-Modus liegen viele Handelstage an einem Kalendertag → nach Handelstagen.
 * Liefert [{key, items, rel: 'today'|'next'|'', n (Handelstage ab heute, nur Turbo), label, ts}]
 */
function calGroups(items) {
  const byDay = !!S.market?.turbo;
  const today = new Date(now()).toDateString();
  const tomorrow = new Date(now() + 86_400_000).toDateString();
  const keyOf = (it) => (byDay && Number.isFinite(it.dayIn) ? `d${Math.max(0, it.dayIn)}` : new Date(it.ts).toDateString() === today && byDay ? 'd0' : new Date(it.ts).toDateString());
  const groups = new Map();
  for (const it of items) {
    const k = keyOf(it);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  return [...groups.entries()].map(([k, list]) => {
    const rel = k === today || k === 'd0' ? 'today' : k === tomorrow || k === 'd1' ? 'next' : '';
    const turbo = k.startsWith('d');
    const n = turbo ? Number(k.slice(1)) : null;
    const label = turbo ? (n === 0 ? `Handelstag ${int(S.market?.day ?? 0)}` : `Handelstag ${int((S.market?.day ?? 0) + n)}`) : wdDate(list[0].ts);
    return { key: k, items: list, rel, n, label, ts: list[0].ts };
  });
}

/** Abzeichen eines Termins: Firmenlogo (mit kleinem Art-Abzeichen) oder farbiges Abzeichen */
function calBadge(i, size = 30) { return i.symbol ? logoBadge(i.symbol, kindOf(i), { size }) : badge(kindOf(i), { size }); }

// ---------------------------------------------------------------- Agenda (Ereigniskalender)
/** Filter der Agenda; „Meine Werte“ = wie „Deine Termine“ im Plan: Depot und Watchlist, dazu Zentralbank, Konjunktur, Wahl */
let calF = 'all';
const CAL_F = [['all', 'Alle'], ['mine', 'Meine Werte'], ['firm', 'Firmen'], ['market', 'Markt & Politik']];
const FIRM_KINDS = new Set(['earnings', 'exdiv', 'agm', 'ipo', 'rating', 'split', 'corporate', 'expiry']);
const MINE_KINDS = new Set(['cb', 'macro', 'election']);
/** Zeilen je Zeitabschnitt, bevor „weitere anzeigen“ den Rest aufklappt */
const CAL_CAP = { today: 8, next: 6, week: 6, nextweek: 5, later: 4 };

function mineSyms() {
  const v = S.plan;
  return new Set([...(v?.watch ?? []).map((w) => w.symbol), ...(v?.events ?? []).map((e) => e.symbol), ...(S.briefing?.holdings ?? []).map((h) => h.symbol)].filter(Boolean));
}
function calPass(i, f, mine) {
  if (f === 'mine') return (i.symbol && mine.has(i.symbol)) || MINE_KINDS.has(i.kind);
  if (f === 'firm') return FIRM_KINDS.has(i.kind);
  if (f === 'market') return !FIRM_KINDS.has(i.kind);
  return true;
}

/**
 * Rating-Überprüfungen, die mit den Quartalszahlen derselben Firma am selben Tag kommen, hängen an der Zahlenzeile
 * (sonst steht jede Firma zweimal da). Sie bleiben sichtbar: Art-Abzeichen „Rating“ und Text in der Detailzeile.
 */
function foldRatings(items) {
  const dayKey = (i) => (S.market?.turbo && Number.isFinite(i.dayIn) ? `d${i.dayIn}` : new Date(i.ts).toDateString());
  const earn = new Map();
  for (const i of items) if (i.kind === 'earnings' && i.symbol) earn.set(`${i.symbol}|${dayKey(i)}`, i);
  const also = new Map();
  const out = [];
  for (const i of items) {
    const e = i.kind === 'rating' && i.symbol && /Quartalszahlen/.test(i.detail ?? '') ? earn.get(`${i.symbol}|${dayKey(i)}`) : null;
    if (e) { if (!also.has(e)) also.set(e, []); also.get(e).push(i); } else out.push(i);
  }
  return out.map((i) => (also.has(i) ? { ...i, also: also.get(i) } : i));
}

/** Zeitabschnitt eines Tages: heute, morgen (nächster Handelstag), diese Woche, nächste Woche, später */
function bucketOf(g) {
  if (g.rel === 'today') return 'today';
  if (g.rel === 'next') return 'next';
  if (g.n !== null) return g.n <= 5 ? 'week' : 'later';
  const d0 = new Date(now()); d0.setHours(0, 0, 0, 0);
  const sun = d0.getTime() + ((7 - d0.getDay()) % 7) * 86_400_000 + 86_399_999;   // Ende dieser Woche (Sonntag)
  return g.ts <= sun ? 'week' : g.ts <= sun + 7 * 86_400_000 ? 'nextweek' : 'later';
}
function bucketLbl(k) {
  const turbo = !!S.market?.turbo;
  return { today: 'Heute', next: turbo ? 'Nächster Handelstag' : 'Morgen', week: turbo ? 'In 2 bis 5 Handelstagen' : 'Diese Woche', nextweek: 'Nächste Woche', later: 'Später' }[k];
}

/** Eine Terminzeile: Uhrzeit · Abzeichen · Titel mit Art · eine Detailzeile · Countdown */
function calRow(i, mine) {
  const lbl = kindLbl(i);
  // „Quartalszahlen Novalith Systems AG“ + Art „Quartalszahlen“ → nur der Firmenname als Titel
  const t = i.symbol && i.title.startsWith(`${lbl} `) ? i.title.slice(lbl.length + 1) : i.title;
  const title = i.symbol ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(i.symbol)}">${esc(t)}</button>` : esc(t);
  const also = i.also ?? [];
  const det = [i.detail, ...also.map((r) => `Rating-Überprüfung: ${String(r.detail ?? '').replace(/^Ratingagentur [^:]+:\s*/, '').replace(/\s*[–-]\s*mit den Quartalszahlen$/, '')}`)].filter(Boolean);
  const own = i.symbol && mine.has(i.symbol);
  const future = i.ts > now();
  return `<li class="tm-row k-${esc(i.kind)}${i.ts < now() ? ' past' : ''}${own ? ' mine' : ''}">
    <time class="tm-t" datetime="${new Date(i.ts).toISOString()}">${time(i.ts)}</time>
    <span class="tm-bd">${calBadge(i, 28)}</span>
    <div class="tm-main"><div class="tm-l1"><b class="tm-title">${title}</b>${kindChip(kindOf(i), lbl)}${also.length ? kindChip('rating', 'Rating') : ''}${own ? '<span class="badge-s tm-own" title="Wert in deinem Depot oder auf deiner Watchlist">deine</span>' : ''}</div>
      ${det.length ? `<div class="tm-det">${esc(det.join(' · '))}</div>` : ''}</div>
    ${future ? `<span class="tm-cd">in ${countdown(i.ts - now())}</span>` : ''}</li>`;
}

function calendarHtml(cal) {
  if (!cal) return skelHtml('list', { n: 6, label: 'Kalender wird geladen …' });
  const mine = mineSyms();
  const all = foldRatings(cal.items);
  const counts = Object.fromEntries(CAL_F.map(([k]) => [k, all.filter((i) => calPass(i, k, mine)).length]));
  const f = loggedIn() || calF !== 'mine' ? calF : 'all';
  const items = all.filter((i) => calPass(i, f, mine));
  const filt = `<div class="seg w-auto mini tm-filter" role="group" aria-label="Termine filtern">${CAL_F.filter(([k]) => k !== 'mine' || loggedIn()).map(([k, l]) => `<button type="button" data-act="calF" data-f="${k}" aria-pressed="${k === f}">${esc(l)} <small>${int(counts[k])}</small></button>`).join('')}</div>`;
  if (!items.length) return `${filt}<p class="muted small tm-none">${f === 'mine' ? 'Keine Termine zu deinen Werten.' : 'Keine Termine.'}</p>`;
  const buckets = new Map();
  for (const g of calGroups(items)) {
    const b = bucketOf(g);
    if (!buckets.has(b)) buckets.set(b, []);
    buckets.get(b).push(g);
  }
  const sec = [...buckets.entries()].map(([b, groups]) => {
    const n = groups.reduce((s, g) => s + g.items.length, 0);
    const cap = CAL_CAP[b] ?? 5;
    // Tagesüberschriften nur in Abschnitten über mehrere Tage (heute und morgen tragen das Datum im Kopf)
    const dayH = (g) => `<li class="tm-dh" role="presentation">${esc(g.label)}</li>`;
    const multi = b !== 'today' && b !== 'next';
    let shown = '', rest = '', k = 0, lastS = null, lastR = null;
    for (const g of groups) {
      for (const i of g.items) {
        if (k++ < cap) { if (multi && lastS !== g.key) { shown += dayH(g); lastS = g.key; } shown += calRow(i, mine); }
        else { if (multi && lastR !== g.key) { rest += dayH(g); lastR = g.key; } rest += calRow(i, mine); }
      }
    }
    const g0 = groups[0];
    const sub = b === 'today' || b === 'next' ? (g0.n !== null ? g0.label : wdDate(g0.ts)) : '';
    return `<section class="tm-b is-${b}" aria-label="${esc(bucketLbl(b))}"><h3 class="tm-bh">${esc(bucketLbl(b))}${sub ? ` <small>${esc(sub)}</small>` : ''}<span class="tm-n">${int(n)}</span></h3>
      <ul class="tm-rows">${shown}</ul>${rest ? `<details class="tm-more" data-k="tm-more-${b}"><summary>Weitere ${int(n - cap)} ${plural(n - cap, 'Termin', 'Termine')} anzeigen</summary><ul class="tm-rows">${rest}</ul></details>` : ''}</section>`;
  }).join('');
  return `${filt}${sec}`;
}

/** Szenario der Saison als Karte */
function scenarioHtml(sc) {
  if (!sc) return '';
  return `<div class="scenario ${sc.id === 'normal' ? 'calm' : ''}"><small>${gl('Szenario')} dieser Saison</small><b>${esc(sc.title)}</b><p>${esc(sc.desc)}</p></div>`;
}

/** Saisonthema (firmgrowth.js): begünstigte Branchen dieser Saison, angekündigtes Thema der nächsten */
function themeHtml(t) {
  if (!t?.now && !t?.next) return '';
  const one = (x, lbl) => (x ? `<div class="scenario calm" id="${lbl === 'now' ? 'themeNow' : 'themeNext'}"><small>${lbl === 'now' ? 'Saisonthema' : 'Angekündigt: Saisonthema der nächsten Saison'}</small><b>${esc(x.title)}</b><p>${esc(x.text)} Rückenwind für ${esc(x.sectors.join(' und '))}.</p></div>` : '');
  return `${one(t.now, 'now')}${one(t.next, 'next')}`;
}

/** Regierungszusammenfassung aus market.politics */
function govLine(po) {
  if (!po) return '';
  return `<p class="gov-line">${icon('parliament')} Regierung <b>${esc(po.coalition?.length ? po.coalition.join('/') : 'ohne Mehrheit')}</b> · ${gl('Rating')} <b>${esc(po.rating ?? '–')}</b>
    ${po.electionAt ? ` · Wahl ${when(po.electionAt)} (in <span class="cd" data-until="${po.electionAt}">${countdown(po.electionAt - now())}</span>)` : ''}
    ${po.noConfidence ? ` · <span class="warn">${gl('Misstrauensvotum')} läuft</span>` : ''}
    <button type="button" class="linkish" data-act="view" data-view="parlament">Politik</button></p>`;
}

function indicatorsHtml(ind) {
  if (!ind) return '<p class="muted small">Frühindikatoren erscheinen zur Monatsmitte.</p>';
  const row = (label, k, d = 1) => {
    const v = ind[k], c = ind.consensus?.[k], su = ind.surprise?.[k];
    return `<tr><th scope="row">${label}</th><td class="num"><b>${num(v, d)}</b></td><td class="num">${num(c, d)}</td><td class="num ${dirCls(su)}">${Number.isFinite(su) ? `${arrow(su)} ${su > 0 ? '+' : ''}${num(su, d)}` : '–'}</td></tr>`;
  };
  return `<div class="scroll-x"><table class="mini-t ind-t"><thead><tr><th></th><th class="num">aktuell</th><th class="num">Konsens</th><th class="num">Überraschung</th></tr></thead><tbody>
      ${row(gl('Einkaufsmanagerindex', 'Einkaufsmanagerindex'), 'pmi')}${row('Klimaindex', 'climate')}</tbody></table></div>
    <p class="small">${ind.pmi >= 50 ? '<span class="up">▲ über 50: Expansion</span>' : '<span class="down">▼ unter 50: Schrumpfung</span>'}${ind.ts ? ` · veröffentlicht ${when(ind.ts)}` : ''}</p>
    <div class="chart-wrap mini"><canvas id="pmiChart" role="img" aria-label="Verlauf Einkaufsmanagerindex mit 50-Linie"></canvas></div>`;
}

function macroHtml(m) {
  if (!m) return '';
  const probs = Object.entries(m.cb?.probs ?? {}).map(([k, v]) => [Number(k), v]).sort((a, b) => a[0] - b[0]);
  const ld = m.lastDecision;
  const cv = m.curve;
  return `${scenarioHtml(S.market?.season?.scenario)}${themeHtml(S.market?.season?.theme)}${govLine(S.market?.politics)}
  <div class="grid2">
  <div>
  <h3 class="h4">Konjunktur</h3>
  <dl class="kv">
    <dt>Leitzins</dt><dd>${num(m.rate, 2)}\u00a0%</dd>
    <dt>Inflation</dt><dd>${num(m.inflation, 1)}\u00a0% <span class="muted small">(Ziel ${num(m.targets?.inflation, 1)}\u00a0%)</span></dd>
    <dt>BIP-Wachstum</dt><dd>${num(m.gdp, 1)}\u00a0%</dd>
    <dt>Arbeitslosigkeit</dt><dd>${num(m.unemployment, 1)}\u00a0%</dd>
    <dt>Marktstimmung</dt><dd class="${dirCls(m.sentiment)}">${arrow(m.sentiment)} ${num(m.sentiment * 100, 0)}</dd>
    ${m.releasedAt ? `<dt>Letzte Daten</dt><dd>${when(m.releasedAt)}</dd>` : ''}
    ${ld ? `<dt>Letzter Zinsentscheid</dt><dd>${ld.decision > 0 ? '+' : ''}${num(ld.decision * 100, 0)}\u00a0Bp. → ${num(ld.rate, 2)}\u00a0%</dd>` : ''}
  </dl>
  ${probs.length ? `<h3 class="h4">Zentralbank – Markterwartung ${m.cbAt ? `(Sitzung ${when(m.cbAt)})` : ''}</h3>
    <div class="probs">${probs.map(([k, v]) => `<div class="prob"><span>${k > 0 ? '+' : ''}${num(k * 100, 0)}\u00a0Bp.</span><div class="meter"><div style="width:${(v * 100).toFixed(0)}%"></div></div><b class="num">${frac(v, 0)}</b></div>`).join('')}</div>` : ''}
  <h3 class="h4">Frühindikatoren</h3>
  ${indicatorsHtml(m.indicators)}
  </div>
  <div>
  <h3 class="h4">${gl('Zinskurve')} Wiborien</h3>
  ${cv ? `<div class="chart-wrap mini"><canvas id="macroCurve" role="img" aria-label="Zinskurve: 2 Jahre ${num(cv.y2, 2)} Prozent, 10 Jahre ${num(cv.y10, 2)} Prozent"></canvas></div>
    <p class="small">2 J. <b>${num(cv.y2, 2)}\u00a0%</b> · 10 J. <b>${num(cv.y10, 2)}\u00a0%</b> · Abstand <b>${num(cv.spread * 100, 0)}\u00a0Bp.</b> ${cv.inverted ? '<span class="badge-s halt">invertiert – Rezessionssignal</span>' : '<span class="badge-s div">normal</span>'}</p>
    <p class="muted small">${gl('Risikoaufschlag')} ${num(cv.riskPremium, 2)}\u00a0Pp. · Auslandszins ${num(cv.foreignRate, 2)}\u00a0% · langfristiges Niveau ${num(cv.longNeutral, 2)}\u00a0%.
      <button type="button" class="linkish" data-act="sym" data-sym="WIB2">WIB2</button> · <button type="button" class="linkish" data-act="sym" data-sym="WIB10">WIB10</button></p>` : '<p class="muted">Keine Daten.</p>'}
  ${gasHtml(m.gas, { link: true, id: 'macroGasChart' })}
  </div></div>
  <div class="ol-wrap">${outlookHtml(m.outlook)}</div>`;
}

/** Diagramme in einer gerenderten Makro-Ansicht zeichnen */
function paintMacro(m) {
  if (!m) return;
  paint($('#macroCurve'), curveChart(m.curve));
  paintGas(m.gas, 'macroGasChart');
  const h = m.indicators?.history ?? [];
  paint($('#pmiChart'), lineChart([{ name: 'Einkaufsmanagerindex', points: h.map((x) => ({ x: x.day, y: x.pmi })) }], {
    hlines: [{ y: 50, label: '50 = Stagnation' }], yMin: 48, yMax: 52, endLabel: h.length > 1 && Number.isFinite(h.at(-1).pmi) ? num(h.at(-1).pmi, 1) : '', yFmt: (v, st) => num(v, st < 1 ? 1 : 0), xFmt: dayAxis, empty: 'Noch kein Verlauf', hoverFmt: (p) => `${dayHover(p.x)}: ${num(p.y, 1)}`,
  }));
}

/** Kurzfassung: beste und schwächste Branche */
function briefOutlook(list) {
  const o = [...list].sort((a, b) => b.total - a.total);
  const f = (x) => `${esc(x.name)} <span class="${dirCls(x.total)}">${x.total > 0 ? '+' : x.total < 0 ? '−' : '±'}${num(Math.abs(x.total), 1)}\u00a0Pp.</span>`;
  return `<span class="small">· vorn ${f(o[0])} · hinten ${f(o.at(-1))}</span>`;
}

/** Kurzzeile einer Meldung im Briefing: Stimmungsstreifen, Logo bzw. Rubrik, Titel, Zeit */
function briefHead(n) {
  const url = safeUrl(n.url);
  const s = n.sentiment ?? 0;
  const ck = newsCat(n), cat = NEWS_CATS[ck];
  const ic = n.symbol ? logo(n.symbol, { size: 20 }) : `<span class="n-cat nc-${ck}" aria-hidden="true">${icon(cat.icon, { size: 14 })}</span>`;
  const title = url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>` : n.symbol ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(n.symbol)}">${esc(n.title)}</button>` : esc(n.title);
  return `<li class="tm-h ${s > 0 ? 'ns-up' : s < 0 ? 'ns-down' : 'ns-flat'}">${ic}<span class="tm-ht">${title}</span>${n.ts ? `<small class="muted">${esc(when(n.ts))}</small>` : ''}</li>`;
}

/** Aufmacher-Bild über den Schlagzeilen des Briefings (antippen öffnet den Lesemodus) */
function briefHero(n) {
  return `<button type="button" class="ill-brief" data-act="newsRead" data-id="${esc(n.id ?? '')}" aria-label="Meldung lesen: ${esc(n.title)}">${illHtml(resized(newsPlan(n), 480, 190))}<span class="ill-brief-t">${esc(n.title)}</span></button>`;
}

/** Morgenbriefing als Zusammenfassung: Kennzahlen, das Wichtigste in Stichpunkten, Schlagzeilen – Details aufklappbar */
function briefingHtml(b) {
  if (!b) return skelHtml('text', { n: 5, label: 'Morgenbriefing wird geladen …' });
  const pa = b.parliament;
  const gvb = b.government;
  const th = S.market?.season?.theme;
  // Kennzahlen: Indizes, vorbörsliche Indikation, Renditen
  const kpi = (lbl, val, ch, cls = '') => `<div class="tm-k${cls}"><small>${lbl}</small><b class="num">${val}</b>${ch ?? ''}</div>`;
  const kpis = [
    kpi('WIBO-10', num(b.index?.value, 0), chg(b.index?.change ?? 0)),
    ...(b.index?.ind ? [kpi(gl('Indikation', 'vorbörslich'), num(b.index.ind.value, 0), chg(b.index.ind.change))] : []),
    ...(S.market?.indices ?? []).filter((x) => x.id !== 'WIBO10').map((x) => kpi(esc(x.name), num(x.value, 0), chg(x.change ?? 0))),
    ...(b.curve ? [kpi('Rendite 2 / 10 J.', `${num(b.curve.y2, 2)} / ${num(b.curve.y10, 2)} %`, b.curve.inverted ? ' <span class="badge-s halt">invertiert</span>' : '')] : []),
  ].join('');
  // das Wichtigste in Stichpunkten (je eine Zeile)
  const key = (ic, html) => `<li><span class="tm-ki" aria-hidden="true">${icon(ic, { size: 15 })}</span><span>${html}</span></li>`;
  const coal = gvb ? esc(gvb.coalition?.parties?.map((id) => S.government?.parties?.find((p) => p.id === id)?.short ?? id.toUpperCase()).join('/') ?? 'ohne Mehrheit') : '';
  const todayN = b.today?.length ?? 0;
  const nextT = (b.today ?? []).find((i) => i.ts > now());
  const keys = [
    key('calendar', todayN ? `${int(todayN)} ${plural(todayN, 'Termin', 'Termine')} in den nächsten 24 Stunden${nextT ? ` – als Nächstes <b>${esc(nextT.title)}</b> ${esc(when(nextT.ts))}` : ''}. <button type="button" class="linkish" data-act="tmJump" data-to="calCard">Zur Agenda</button>` : 'Heute keine Termine mehr.'),
    b.scenario || th?.now ? key('flag', `${b.scenario ? `Saison: <b>${esc(b.scenario.title)}</b>` : ''}${b.scenario && th?.now ? ' · ' : ''}${th?.now ? `Thema <b>${esc(th.now.title)}</b> – Rückenwind für ${esc(th.now.sectors.join(' und '))}` : ''}`) : '',
    gvb ? key('parliament', `Regierung <b>${coal}</b>${gvb.coalition?.head ? ` (${esc(gvb.coalition.head)})` : ''} · ${gl('Rating')} <b>${esc(gvb.rating ?? '–')}</b>${gvb.election ? ` · Wahl ${esc(when(gvb.election))}` : ''}`) : '',
    pa?.bill ? key('ballot', `${esc(pa.bill.title)}: Markt erwartet <b>${frac(pa.probability, 0)}</b> für das Inkrafttreten, Abstimmung endet ${esc(when(pa.endsAt))}. <button type="button" class="linkish" data-act="view" data-view="parlament">Zur Abstimmung</button>`)
      : pa?.pipeline?.length ? key('ballot', `${int(pa.pipeline.length)} ${plural(pa.pipeline.length, 'Vorlage', 'Vorlagen')} im Verfahren, z. B. „${esc(pa.pipeline[0].bill.title)}“ (${esc(pa.pipeline[0].stageLabel)}). <button type="button" class="linkish" data-act="view" data-view="parlament">Zur Gesetzgebung</button>`) : '',
    b.ratingChanges?.length ? key('scales', `${gl('Rating')}-Änderungen: ${b.ratingChanges.map((r) => `<button type="button" class="linkish" data-act="sym" data-sym="${esc(r.symbol)}">${esc(r.name)}</button> ${esc(r.from)} → ${ratingBadge(r.to)} <span class="${r.kind === 'up' ? 'up' : 'down'}">${r.kind === 'up' ? 'Hochstufung' : r.kind === 'default' ? 'Zahlungsausfall' : 'Herabstufung'}</span>`).join(' · ')}`) : '',
  ].filter(Boolean).join('');
  // Aufklappbares: Indikationen, Positionen, Saison und Politik, Märkte, Branchen
  const fold = (k, sum, body, open = false) => `<details class="tm-fold" data-k="tmb-${k}"${open ? ' open' : ''}><summary>${sum}</summary><div class="tm-fold-b">${body}</div></details>`;
  const ind = b.indMoves?.length ? fold('ind', `Vorbörsliche ${gl('Indikation', 'Indikationen')} <small class="muted">${int(b.indMoves.length)}</small>`,
    `<p class="muted small">Ohne Handel steht der Kurs; so würden diese Werte nach heutigem Stand eröffnen.</p><ul class="plain brief-ind">${b.indMoves.map((x) => `<li><button type="button" class="linkish sym-tag" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 18 })}${esc(x.symbol)}</button> <span class="muted">${esc(x.name)}</span> <span class="num">${num(x.last)} → <b>${num(x.ind)}</b></span> ${chg(x.change)}</li>`).join('')}</ul>`, true) : '';
  const pos = b.holdings?.length ? fold('pos', `Deine Positionen <small class="muted">${int(b.holdings.length)}</small>`, `<div class="scroll-x"><table class="brief-pos"><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Kurs</th><th class="num">Vortag</th><th class="num">${gl('Indikation', 'Indikativ')}</th><th class="num">Änd.</th></tr></thead><tbody>
      ${b.holdings.map((h) => `<tr><td><button type="button" class="linkish sym-tag" data-act="sym" data-sym="${esc(h.symbol)}">${logo(h.symbol, { size: 18 })}${esc(h.symbol)}</button></td><td class="num">${int(h.qty)}</td><td class="num">${num(h.last)}</td><td class="num">${num(h.prevClose)}</td><td class="num">${h.indicative ? num(h.indicative) : '–'}</td><td class="num">${chg(h.indicative ? (h.indicative / h.last - 1) * 100 : h.change)}</td></tr>`).join('')}</tbody></table></div>`)
    : loggedIn() ? emptyArt('briefcase', 'Keine offenen Positionen.', { size: 'sm', cls: 'tm-none' }) : '';
  const gov = gvb ? `<p class="gov-line">${icon('parliament')} Regierung <b>${coal}</b>${gvb.coalition?.head ? ` (Regierungschef/in ${esc(gvb.coalition.head)})` : ''} · ${gl('Rating')} <b>${esc(gvb.rating ?? '–')}</b>${gvb.election ? ` · Wahl ${when(gvb.election)}` : ''}</p>` : '';
  const pol = fold('pol', 'Saison, Regierung und politische Lage', `${scenarioHtml(b.scenario)}${themeHtml(th)}${gov}${polBriefHtml(b.polBrief)}`);
  const mk = b.assets?.length ? fold('mk', `Zinsen, Rohstoffe und Devisen <small class="muted">${int(b.assets.length)}</small>`, `<div class="chips">${b.assets.map((x) => `<button type="button" class="chip linkchip" data-act="sym" data-sym="${esc(x.symbol)}">${esc(x.symbol)} ${num(x.last)} ${chg(x.change)}</button>`).join('')}</div>`) : '';
  const ol = b.macro?.outlook?.length ? `<details class="tm-fold ol-brief" data-k="tmb-ol"><summary>${gl('Branchenausblick')} ${briefOutlook(b.macro.outlook)}</summary><div class="tm-fold-b">${outlookHtml(b.macro.outlook, { title: false })}</div></details>` : '';
  // Schlagzeilen seit Handelsschluss: vier kurz, alle ausführlich aufklappbar
  const news = b.news ?? [];
  const heads = news.length ? `${briefHero(news[0])}<ul class="plain tm-heads">${news.slice(0, 4).map(briefHead).join('')}</ul>
    ${fold('news', `Alle ${int(news.length)} ${plural(news.length, 'Meldung', 'Meldungen')} ausführlich`, newsList(news))}` : emptyArt('news', 'Keine neuen Meldungen seit dem letzten Handelsschluss.', { size: 'sm', cls: 'tm-none' });
  return `<p class="tm-phase">${esc(b.phaseText)}${b.reportingSeason ? ' <span class="badge-s earn">Berichtssaison</span>' : ''}</p>
    <div class="tm-kpis">${kpis}</div>
    <div class="tm-brief">
      <div class="tm-bcol"><h3 class="h4">Das Wichtigste</h3><ul class="plain tm-keys">${keys}</ul>${ind}${pos}${pol}${mk}${ol}</div>
      <div class="tm-bcol"><h3 class="h4">Seit Handelsschluss</h3>${heads}</div>
    </div>`;
}

// ================================================================ Börsengänge
const IPO_STATUS = { listed: ['badge-s div', 'notiert'], cancelled: ['badge-s halt', 'abgesagt'], signup: ['badge-s auction', 'Zeichnung'] };
function ipoHtml(v) {
  if (!v) return skelHtml('list', { n: 2, label: 'Börsengänge werden geladen …' });
  const open = v.pending.map((x) => `<article class="ipo">
      <h3 class="h4 with-logo">${logo(x.symbol, { size: 32, name: x.name })}${esc(x.name)} <span class="muted">(${esc(x.symbol)}) · ${esc(x.sectorName ?? x.sector)}</span> <span class="badge-s auction">Zeichnung bis ${dayLbl(x.closeDay, { year: false, wd: true })}</span></h3>
      <p class="small">${storyShortHtml(x.story, x.desc)} Sitz: ${esc(x.hq)}, gegründet ${esc(x.founded)}, ${int(x.employees)} Beschäftigte.</p>
      ${x.news ? `<p class="small muted">Anlass: eine echte Meldung – „${esc(x.news)}“. Das Unternehmen in Wiborien ist frei erfunden.</p>` : ''}
      <dl class="kv-row">
        <div><dt>Preisspanne</dt><dd class="num">${num(x.lo)}–${num(x.hi)}\u00a0€</dd></div>
        <div><dt>Angebot</dt><dd class="num">${int(x.offered)} St.</dd></div>
        <div><dt>Wachstum erwartet</dt><dd class="num">${frac(x.growth, 0)}</dd></div>
        <div><dt>Dividende</dt><dd>${x.payout > 0 ? 'geplant' : 'keine'}</dd></div>
        <div><dt>Zeichner</dt><dd class="num">${int(x.subscribers)}</dd></div>
      </dl>
      <details class="tm-fold" data-k="ipo-more-${esc(x.id)}"><summary>Kurzprospekt und Firmengeschichte</summary><div class="tm-fold-b">${prospectusHtml(x.prospectus)}${storyDetailsHtml(x.story)}</div></details>
      ${loggedIn() ? `<form class="ipo-form row-form" data-id="${esc(x.id)}">
        <div class="field"><label for="ipoQ-${esc(x.id)}">Stückzahl zeichnen</label><input id="ipoQ-${esc(x.id)}" data-k="ipoQ-${esc(x.id)}" type="number" inputmode="numeric" min="0" step="1" value="${x.mine || ''}" placeholder="z. B. 100"></div>
        <button type="submit" class="btn small">${x.mine ? 'Zeichnung ändern' : 'Zeichnen'}</button>
        ${x.mine ? `<button type="button" class="btn ghost small" data-act="ipoCancel" data-id="${esc(x.id)}">Zurückziehen</button>` : ''}
      </form>
      <p class="muted small">${x.mine ? `Du hast <b>${int(x.mine)}</b> Aktien gezeichnet. ` : ''}${x.cap ? `Zeichnen kannst du bis zu <b>${int(Math.floor(x.cap.free / x.hi))}</b> Aktien: höchstens ${int(x.cap.pct)} % deines Depotwerts (${eur(x.cap.max, 0)})${x.cap.used > 0 ? `, davon ${eur(x.cap.used, 0)} schon in anderen Zeichnungen` : ''}. ` : ''}Bis zur Zuteilung wird der Höchstpreis als Kaufkraft reserviert. Bei Überzeichnung wird anteilig zugeteilt; ist die Nachfrage zu gering, wird der Börsengang abgesagt.</p>` : '<p class="muted small">Zum Zeichnen bitte anmelden.</p>'}
    </article>`).join('');
  const hist = v.history.length ? `<h3 class="h4">Zuletzt</h3><ul class="plain">${v.history.map((h) => {
    const [cls, lbl] = IPO_STATUS[h.status] ?? ['badge-s', h.status];
    return `<li><span class="${cls}">${lbl}</span> ${h.status === 'listed' ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(h.symbol)}">${esc(h.name)} (${esc(h.symbol)})</button> – Ausgabepreis ${num(h.price)}\u00a0€` : esc(h.name)}${h.ratio !== null ? ` · ${num(h.ratio, 1)}-fach gezeichnet` : ''}</li>`;
  }).join('')}</ul>` : '';
  return (open || '<p class="muted small tm-none">Gerade läuft keine Zeichnung. Neue Börsengänge werden in den Nachrichten angekündigt – manchmal ausgelöst durch echte Meldungen.</p>') + hist;
}

// ================================================================ Plan für den nächsten Handelstag
const SIDE = { buy: 'Kauf', sell: 'Verkauf' };
function planHtml(v) {
  if (!loggedIn()) return '<p class="muted">Melde dich an, um Watchlist, Kursalarme und deinen Wochenrückblick zu sehen.</p>';
  if (!v) return skelHtml('list', { n: 3, label: 'Dein Plan wird geladen …' });
  const symBtn = (s) => `<button type="button" class="linkish sym-tag" data-act="sym" data-sym="${esc(s)}">${logo(s, { size: 18 })}${esc(s)}</button>`;
  const r = v.recap;
  // Stand: der Rückblick entsteht zum letzten Handelsschluss der Woche und bleibt bis zum nächsten so stehen – die
  // Wochenrangliste läuft dagegen mit dem Abend- und Wochenendhandel weiter
  const recap = r ? `<div class="recap"><h3 class="h4">Wochenrückblick${r.sinceSeason ? ' <small class="muted">ab Saisonstart</small>' : ''}${r.ts ? ` <small class="muted">· Stand Handelsschluss ${esc(wdDate(r.ts))}</small>` : ''}</h3>
    <p><b class="${dirCls(r.pct)}">${r.pct >= 0 ? '+' : ''}${num(r.pct, 2)}\u00a0%</b> · Platz ${int(r.rank)} von ${int(r.of)}${r.index !== null ? ` · WIBO-10 ${r.index >= 0 ? '+' : ''}${num(r.index, 2)}\u00a0%` : ''}${r.rivals ? ` · ${int(r.rivalsBeaten)} von ${int(r.rivals)} Rivalen geschlagen` : ''}</p>
    <p class="small">${r.best ? `Bester Trade: ${symBtn(r.best.symbol)} <span class="up">+${eur(r.best.realized)}</span>` : 'Kein Gewinntrade.'}${r.worst ? ` · Schlechtester: ${symBtn(r.worst.symbol)} <span class="down">${eur(r.worst.realized)}</span>` : ''}${r.topRival ? ` · Stärkster Rivale: ${esc(r.topRival.name)} (${r.topRival.pct >= 0 ? '+' : '−'}${num(Math.abs(r.topRival.pct), 2)}\u00a0%)` : ''}</p></div>` : '';
  const orders = v.orders.length ? `<ul class="plain small">${v.orders.map((o) => `<li>${symBtn(o.symbol)} ${SIDE[o.side] ?? esc(o.side)} ${int(o.qty)} St. · ${esc(o.type)}${o.price ? ` ${num(o.price)}\u00a0€` : ''}${o.trigger ? ` · Auslöser ${num(o.trigger)}\u00a0€` : ''}</li>`).join('')}</ul>` : '<p class="muted small">Keine offenen Orders. Limit-Orders, die du jetzt erfasst, gehen in die Eröffnungsauktion.</p>';
  prefetchFacts(v.watch.map((w) => w.symbol));   // ein Aufruf für alle Steckbriefe der Watchlist (je Handelstag zwischengespeichert)
  const watch = v.watch.length ? `<div class="scroll-x"><table class="small"><thead><tr><th>Wert</th><th class="num">Kurs</th><th class="num" title="Handelstag: offizieller Schluss ggü. Vortag (ohne außerbörslichen Kurs wie die Marktliste)">Tag</th><th class="num" title="außerbörslich ggü. Schlusskurs">Abend</th><th class="num" title="Vorbörsliche Indikation">Ind.</th></tr></thead><tbody>${v.watch.map((w) => `<tr class="sb-has"><td>${fcToggleHtml(w.symbol)}${symBtn(w.symbol)}${w.held ? ' <span class="badge-s" title="im Depot">Depot</span>' : ''}</td><td class="num">${num(w.last)}</td><td class="num ${dirCls(w.change)}">${pct(w.change)}</td><td class="num ${w.eveChange === null ? '' : dirCls(w.eveChange)}">${w.eveChange === null ? '–' : pct(w.eveChange)}</td><td class="num ${w.ind ? dirCls(w.ind.change) : ''}">${w.ind ? `${num(w.ind.price)} <small>${pct(w.ind.change)}</small>` : '\u2013'}</td></tr>${fcRowHtml(w.symbol, 5)}`).join('')}</tbody></table></div><p class="muted small sb-hint">${icon('info', { size: 13 })} Steckbrief je Firma: Knopf vor dem Kürzel – oder mit der Maus auf ein Kürzel zeigen bzw. am Handy lange drücken.</p>` : '<p class="muted small">Noch nichts gemerkt – „☆ Merken“ auf der Seite einer Aktie.</p>';
  const dist = (a) => { const t = S.tickerMap?.get(a.symbol); return t?.last && a.price > 0 ? (a.price / t.last - 1) * 100 : null; };
  const alerts = v.alerts.length ? `<ul class="plain small al-plan">${v.alerts.map((a) => { const d = dist(a); return `<li>${symBtn(a.symbol)} ${isPctAlert(a) ? esc(alertLabel(a)) : `${a.dir === 'above' ? '≥' : '≤'} ${num(a.price)}\u00a0€`}${d !== null ? ` <span class="muted">(${d > 0 ? '+' : '−'}${num(Math.abs(d), 1)}\u00a0%)</span>` : ''}${a.note ? `<br><span class="muted al-plan-note">${esc(a.note)}</span>` : ''}</li>`; }).join('')}</ul>
    <button type="button" class="btn ghost small" data-act="alertsEdit">Alarme bearbeiten</button>` : emptyArt('bell', 'Keine Kursalarme – „Kursalarm“ auf der Seite einer Aktie.', { size: 'sm' });
  // Deine Termine stehen in der Agenda (Filter „Meine Werte“); hier nur der nächste als Hinweis
  const nextEv = v.events.find((e) => e.ts > now()) ?? v.events[0];
  // gezählt wie der Filter „Meine Werte“ der Agenda (der Plan selbst liefert höchstens zwölf Termine)
  const evN = S.calendar ? foldRatings(S.calendar.items).filter((i) => calPass(i, 'mine', mineSyms())).length : foldRatings(v.events).length;
  const events = v.events.length ? `<p class="small">${int(evN)} ${plural(evN, 'Termin', 'Termine')} zu deinen Werten${nextEv ? ` – als Nächstes <b>${esc(nextEv.title)}</b> ${esc(when(nextEv.ts))}` : ''}.</p>
    <button type="button" class="btn ghost small" data-act="calF" data-f="mine">In der Agenda zeigen</button>` : emptyArt('calendar', 'Keine Termine zu deinen Werten.', { size: 'sm' });
  const c = v.clan;
  const clan = c ? `<p class="small">Clan-Wochenziel <b>${esc(c.name)}</b>: ${int(c.pts)} / ${int(c.goal)}\u00a0Punkte${c.done ? ' <span class="up">✓ erreicht</span>' : ''} · dein Beitrag ${int(c.mine)} <span class="muted">(${esc(c.rules)})</span></p>` : '';
  return `${recap}<div class="plan-grid">
    <div><h3 class="h4 pg-h">${badge('order', { size: 20 })}Orders für die Eröffnung</h3>${orders}</div>
    <div><h3 class="h4 pg-h">${badge('alert', { size: 20 })}Kursalarme</h3>${alerts}</div>
    <div class="pg-watch"><h3 class="h4 pg-h">${badge('watch', { size: 20 })}Watchlist</h3>${watch}</div>
    <div><h3 class="h4 pg-h">${badge('calendar', { size: 20 })}Deine Termine</h3>${events}</div></div>${clan}`;
}
async function loadPlan() {
  if (!loggedIn()) return;
  try { S.plan = (await request('plan')).plan; } catch { /* egal */ }
  if (S.view === 'termine') renderTermine();
}

// ================================================================ Prognose-Tippspiel
/** gewählte Sicherheit je offener Frage (1 vorsichtig, 2 normal, 3 sicher); ohne Wahl die des eigenen Tipps */
const tipLvl = new Map();
const lvlOf = (q) => tipLvl.get(q.id) ?? q.mineLvl ?? 2;
/** Tipp-Punkte: eine Nachkommastelle nur, wenn nötig („+7,5“, „+10“) */
const pts1 = (x) => num(x, Math.abs(Math.round(x * 10) % 10) ? 1 : 0);
const sgnPts = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${pts1(Math.abs(x))}`;
function predictHtml(v) {
  if (!v) return skelHtml('cards', { n: 3, label: 'Tippspiel wird geladen …' });
  const opt = (q, o) => {
    const on = q.mine === o.key;
    if (q.status === 'open') {
      const pay = o.pay?.find((x) => x.lvl === lvlOf(q));
      return `<button type="button" class="chip tip-opt ${on ? 'on' : ''}" data-act="tip" data-id="${esc(q.id)}" data-c="${esc(o.key)}" data-lvl="${lvlOf(q)}" aria-pressed="${on}" ${loggedIn() ? '' : 'disabled'}${pay ? ` title="Treffer ${sgnPts(pay.win)}, Fehltipp ${sgnPts(pay.lose)} Punkte (${int(pay.conf)} % sicher)"` : ''}>${esc(o.label)}${pay ? ` <small class="tip-pay"><span class="up">${sgnPts(pay.win)}</span>/<span class="down">${sgnPts(pay.lose)}</span></small>` : ''}</button>`;
    }
    const right = q.correct === o.key;
    return `<span class="chip tip-opt ${on ? 'on' : ''} ${right ? 'right' : ''}">${right ? '✓ ' : ''}${esc(o.label)}${o.share !== null ? ` <small>${frac(o.share, 0)}</small>` : ''}</span>`;
  };
  const conf = (q) => (q.status === 'open' && loggedIn() ? `<div class="seg w-auto mini tip-conf" role="group" aria-label="Sicherheit des Tipps">${(v.conf ?? []).map((c) => `<button type="button" data-act="tipLvl" data-id="${esc(q.id)}" data-lvl="${int(c.lvl)}" aria-pressed="${c.lvl === lvlOf(q)}">${esc(c.label)}</button>`).join('')}</div>` : '');
  const res = (q) => (q.void ? '<span class="muted">Ohne Wertung.</span>' : q.mine ? `${(q.hit ?? q.mine === q.correct) ? '<span class="up">Richtig getippt!</span>' : '<span class="down">Daneben.</span>'}${Number.isFinite(q.got) ? ` <b class="${q.got >= 0 ? 'up' : 'down'}">${sgnPts(q.got)}\u00a0Punkte</b>` : ''}` : '<span class="muted">Nicht getippt.</span>');
  const qHtml = (q) => `<li class="tip-q"><div>${q.round === 'day' ? '<span class="badge-s">Tagesrunde</span> ' : ''}${esc(q.text)} <span class="muted small">${q.status === 'open' ? `· Tipps bis ${when(q.lockAt)}` : ''}${q.tips ? ` · ${int(q.tips)} Tipps` : ''}${q.mine && q.status !== 'done' ? ` · dein Tipp: ${esc(['vorsichtig', 'normal', 'sicher'][(q.mineLvl ?? 2) - 1] ?? 'normal')}` : ''}</span></div>
    <div class="tip-act">${conf(q)}<div class="chips">${q.options.map((o) => opt(q, o)).join('')}</div></div>
    ${q.status === 'done' ? `<div class="small">${res(q)}${q.detail ? ` <span class="muted">${esc(q.detail)}</span>` : ''}</div>` : ''}</li>`;
  const me = v.me ? `<p class="small">Deine Saison: <b>${pts1(v.me.pts)}\u00a0Punkte</b> · ${int(v.me.hits)} von ${int(v.me.n)} richtig (${frac(v.me.rate, 0)}) · Serie ${int(v.me.streak)} (beste ${int(v.me.best)})</p>` : '';
  const board = v.board.length ? `<details class="tip-board"><summary>Rangliste „Prognose-Profis“ (Saison ${int(v.season)})</summary><table><thead><tr><th>#</th><th>Spieler</th><th class="num">Punkte</th><th class="num">Treffer</th><th class="num">Serie</th></tr></thead><tbody>
    ${v.board.map((r, i) => `<tr><td>${i + 1}</td><td>${player(r.name)}${r.bot ? ' <span class="badge-s" title="Rivale">KI</span>' : ''}</td><td class="num">${pts1(r.pts)}</td><td class="num">${frac(r.rate, 0)}</td><td class="num">${int(r.best)}</td></tr>`).join('')}</tbody></table></details>` : '';
  return `${me}
    ${v.open.length ? `<h3 class="h4">Jetzt tippen</h3><p class="muted small">Erst die Sicherheit wählen, dann die Antwort. Treffer bringen Punkte, Fehltipps kosten Punkte – je sicherer, desto mehr. Wer rät, verliert im Mittel.</p><ul class="plain tip-list">${v.open.map(qHtml).join('')}</ul>` : `<p class="muted">Neue Fragen gibt es ${v.dayRound ? 'ab der Eröffnung (Tagesrunde) und ' : ''}nach Handelsschluss – getippt wird für den nächsten Handelstag.</p>`}
    ${v.waiting.length ? `<h3 class="h4">Wird aufgelöst</h3><ul class="plain tip-list">${v.waiting.map(qHtml).join('')}</ul>` : ''}
    ${v.done.length ? `<details class="tm-fold" data-k="tip-done"><summary>Aufgelöst <small class="muted">${int(v.done.length)}</small></summary><ul class="plain tip-list">${v.done.map(qHtml).join('')}</ul></details>` : ''}
    ${board}`;
}
async function loadPredict() {
  try { S.predict = (await request('predictList')).predict; } catch { /* egal */ }
  if (S.view === 'termine') renderTermine();
}

// ================================================================ Hauptversammlungen
const VOTE_LBL = { yes: 'Ja', no: 'Nein', abstain: 'Enthaltung' };
function agmHtml(v) {
  if (!v) return skelHtml('list', { n: 2, label: 'Hauptversammlungen werden geladen …' });
  const open = v.open.map((m) => {
    const can = loggedIn() && (m.canVote ?? m.myQty > 0);
    const rows = m.items.map((it) => {
      const mine = m.mine?.[it.key] ?? '';
      return `<fieldset class="agm-item"><legend>${icon(it.icon)} ${esc(it.title)}${it.counter ? ' <span class="badge-s">Gegenantrag</span>' : ''}</legend>
        <p class="small">${esc(it.desc)}</p>
        <p class="small muted">Empfehlung ${esc(v.advisor)}: <b>${it.advice === 'yes' ? 'Zustimmen' : 'Ablehnen'}</b>${it.avw ? ` · ${esc(v.avw ?? 'Aktionärsvereinigung')}: <b>${VOTE_LBL[it.avw]}</b>` : ''} · Markt erwartet Annahme zu ${frac(it.p, 0)}</p>
        ${can ? `<div class="seg agm-vote" role="radiogroup" aria-label="Stimme zu ${esc(it.title)}">${['yes', 'no', 'abstain'].map((c) => `<label class="seg-radio"><input type="radio" name="agm-${esc(m.id)}-${esc(it.key)}" value="${c}" data-item="${esc(it.key)}" ${mine === c ? 'checked' : ''}> ${VOTE_LBL[c]}</label>`).join('')}</div>` : ''}
      </fieldset>`;
    }).join('');
    const need = can && m.myQty > 0 && !m.mine;
    const state = m.mine ? '<span class="badge-s div">abgestimmt</span>' : need ? '<span class="badge-s earn">deine Stimme fehlt</span>' : '';
    return `<details class="agm" data-k="agm-${esc(m.id)}"${need ? ' open' : ''}>
      <summary class="agm-sum">${logo(m.symbol, { size: 28 })}<span class="agm-st"><b>${esc(m.name)}</b> <span class="muted">(${esc(m.symbol)})</span><small class="muted">${int(m.items.length)} ${plural(m.items.length, 'Tagesordnungspunkt', 'Tagesordnungspunkte')} · Abstimmung bis ${when(m.endsAt)}</small></span>${m.live ? '<span class="badge-s allday">läuft jetzt</span>' : ''}${state}</summary>
      <p class="small agm-co"><button type="button" class="linkish" data-act="sym" data-sym="${esc(m.symbol)}">${esc(m.name)} öffnen</button></p>
      <form class="agm-form" data-id="${esc(m.id)}">${rows}
        ${can ? `<div class="btn-row"><button type="submit" class="btn small">${m.mine ? 'Stimmen ändern' : m.myQty > 0 ? `Mit ${int(m.myQty)} ${plural(m.myQty, 'Stimme', 'Stimmen')} abstimmen` : 'Als Vertreter abstimmen'}</button></div>` : ''}
      </form>
      <p class="muted small">${int(m.voters)} ${plural(m.voters, 'Aktionär hat', 'Aktionäre haben')} abgestimmt. ${can ? 'Gezählt wird dein Bestand bei Versammlungsende (höchstens so viel wie bei der Stimmabgabe).' : loggedIn() ? `Abstimmen können nur Aktionäre – kaufe ${esc(m.symbol)}-Aktien, auch abends über den Market Maker.` : 'Zum Abstimmen bitte anmelden.'}</p>
      ${loggedIn() ? agmSocialHtml(m, v) : ''}
    </details>`;
  }).join('');
  const hist = v.history.length ? `<details class="tm-fold" data-k="agm-hist"><summary>Ergebnisse der letzten Versammlungen <small class="muted">${int(v.history.length)}</small></summary><ul class="plain agm-hist">${v.history.map((h) => `<li><b>${esc(h.name)}</b>: ${h.results.map((r) => `${esc(r.title)} <span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'angenommen' : 'abgelehnt'}</span> (${num(r.share, 1)}\u00a0%)${(r.ok ? 'yes' : 'no') !== r.advice ? ' <span class="badge-s halt" title="gegen die Empfehlung">Überraschung</span>' : ''}`).join(' · ')} <span class="muted small">· ${int(h.voters)} Spieler, ${int(h.playerVotes)} Spielerstimmen${h.proxyVotes ? `, davon ${int(h.proxyVotes)} per Vollmacht` : ''}</span></li>`).join('')}</ul></details>` : '';
  return (open ? `<div class="agm-list">${open}</div>` : '<p class="muted small tm-none">Gerade keine Hauptversammlung. Jede Aktie lädt einmal pro Saison ein – abgestimmt wird abends und am Wochenende.</p>') + (loggedIn() ? agmMineHtml(v) : '') + hist;
}
async function loadAgm() {
  try { S.agm = (await request('agmList')).agm; } catch { /* egal */ }
  if (S.view === 'termine') renderTermine();
}

async function loadTermine() {
  try {
    const [c, b, i, a, pr] = await Promise.all([request('calendar'), request('briefing'), request('ipoList'), request('agmList'), request('predictList')]);
    S.calendar = c.calendar; S.briefing = b.briefing; S.ipo = i.ipo; S.agm = a.agm; S.predict = pr.predict;
    if (loggedIn()) S.plan = (await request('plan')).plan;
  } catch (e) { toast(e.message, 'err'); }
  renderTermine();
}
async function loadIpo() {
  try { S.ipo = (await request('ipoList')).ipo; } catch { /* egal */ }
  if (S.view === 'termine') renderTermine();
}
async function ipoSubscribe(id, qty) {
  try {
    await request('ipoSubscribe', { id, qty });
    toast(qty ? `${int(qty)} Aktien gezeichnet – Kaufkraft reserviert.` : 'Zeichnung zurückgezogen.', 'ok');
  } catch (e) { toast(e.message, 'err'); }
  loadIpo();
}

/** Kartenkopf der Termine-Seite: Abzeichen, Titel, Hinweis-Abzeichen links, Knöpfe rechts */
// Leerzeichen zwischen den Teilen: help.js erkennt die Karte am Titelanfang („Morgenbriefing“ + Wortgrenze)
const tmHead = (kind, title, { note = '', acts = '' } = {}) => `<h2 class="card-h"><span class="ch-t">${badge(kind, { size: 22 })}${title}</span>${note ? ` ${note}` : ''}${acts ? ` <span class="ch-acts">${acts}</span>` : ''}</h2>`;

/**
 * Termine & Briefing: oben Sprungmarken, dann Briefing (Zusammenfassung), Agenda nach Heute/Morgen/Woche mit dem
 * persönlichen Plan daneben, danach Tippspiel, Hauptversammlungen und Börsengänge. Die Karten-IDs (calCard, planCard,
 * tipCard, agmCard, ipoCard) sind Sprungziele von „Mein Tag“, Einstieg und Aufgaben – nicht umbenennen.
 */
function renderTermine() {
  const tipsOpen = S.predict?.open?.filter((q) => !q.mine).length ?? 0;
  const agmNeed = S.agm?.open?.some((m) => m.myQty > 0 && !m.mine);
  const agmN = S.agm?.open?.length ?? 0;
  const ipoN = S.ipo?.pending?.length ?? 0;
  const todayN = S.calendar ? calGroups(S.calendar.items).find((g) => g.rel === 'today')?.items.length ?? 0 : 0;
  const jump = (to, lbl, n = '', hot = false) => `<button type="button" class="chip tm-j${hot ? ' hot' : ''}" data-act="tmJump" data-to="${to}">${lbl}${n !== '' ? ` <b>${n}</b>` : ''}</button>`;
  const nav = `<nav class="tm-jump" aria-label="Abschnitte">${[
    jump('briefCard', 'Briefing'), jump('calCard', 'Agenda', todayN ? `${int(todayN)} heute` : ''), loggedIn() ? jump('planCard', 'Dein Plan') : '',
    jump('tipCard', 'Tippspiel', tipsOpen ? `${int(tipsOpen)} offen` : '', tipsOpen > 0), jump('agmCard', 'Hauptversammlungen', agmNeed ? 'Stimme fehlt' : agmN ? int(agmN) : '', !!agmNeed),
    jump('ipoCard', 'Börsengänge', ipoN ? `${int(ipoN)} in Zeichnung` : '', ipoN > 0),
  ].join('')}</nav>`;
  patch($('#v-termine'), `<div class="page tm">${nav}
    <div class="card" id="briefCard">${tmHead('briefing', 'Morgenbriefing', { acts: '<button type="button" class="btn ghost small" data-act="reloadTermine">Aktualisieren</button>' })}<div class="body">${briefingHtml(S.briefing)}</div></div>
    <div class="tm-grid">
      <div class="card" id="calCard">${tmHead('calendar', 'Ereigniskalender', { note: S.calendar?.reportingSeason ? '<span class="badge-s earn">Berichtssaison</span>' : '', acts: '<button type="button" class="btn ghost small" data-act="calSub" title="Termine in der eigenen Kalender-App (iPhone, Mac, Google, Outlook)">Im Kalender abonnieren</button>' })}<div class="body">${calendarHtml(S.calendar)}</div></div>
      <div class="card tm-side" id="planCard">${tmHead('plan', 'Dein Plan')}<div class="body">${planHtml(S.plan)}</div></div>
    </div>
    <div class="card" id="tipCard">${tmHead('predict', 'Prognose-Tippspiel', { note: tipsOpen ? `<span class="badge-s earn">${int(tipsOpen)} offen</span>` : '' })}<div class="body">${predictHtml(S.predict)}</div></div>
    <div class="card" id="agmCard">${tmHead('agm', 'Hauptversammlungen', { note: agmNeed ? '<span class="badge-s earn">deine Stimme fehlt</span>' : '' })}<div class="body">${agmHtml(S.agm)}</div></div>
    <div class="card" id="ipoCard">${tmHead('ipo', 'Börsengänge', { note: ipoN ? `<span class="badge-s auction">${int(ipoN)} in Zeichnung</span>` : '' })}<div class="body">${ipoHtml(S.ipo)}</div></div>
  </div>`);
}

function eventsHtml() {
  const ICON = { market: 'bell', policy: 'parliament', politics: 'ballot', corporate: 'handshake', macro: 'chart-up', battle: 'swords', achievement: 'medal', regulator: 'scales', player: 'user', season: 'flag', admin: 'wrench' };
  // Tagestrenner, damit nach 08:21 von heute nicht kommentarlos 18:00 von gestern folgt
  let lastDay = null;
  const rows = S.events.slice(0, 80).map((e) => {
    const d = evDay(e.ts);
    const sep = d !== lastDay ? `<li class="ev-day" role="presentation">${esc(d)}</li>` : '';
    lastDay = d;
    return `${sep}<li class="ev-${ICON[e.kind] ? esc(e.kind) : 'info'}"><span class="ic n-cat" aria-hidden="true">${icon(ICON[e.kind] ?? 'info', { size: 16 })}</span><span class="ev-t muted">${time(e.ts)}</span><span class="ev-x">${esc(e.text)}</span></li>`;
  }).join('');
  return S.events.length ? `<ul class="events">${rows}</ul>` : emptyArt('flag', 'Noch keine Ereignisse – Krisen, Streiks und Sondertage erscheinen hier.', { size: 'sm' });
}

/** Überschrift eines Tages in der Ereignisliste: „Heute, Fr 04.12.“, „Gestern, Do 03.12.“, sonst „Mi 02.12.“ */
export function evDay(ts, ref = Date.now()) {
  const d0 = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const diff = Math.round((d0(ref) - d0(ts)) / 86_400_000);
  return diff === 0 ? `Heute, ${wdDate(ts)}` : diff === 1 ? `Gestern, ${wdDate(ts)}` : wdDate(ts);
}

function casesHtml() {
  if (!S.cases) return skelHtml('list', { n: 3, label: 'Verfahren werden geladen …' });
  return S.cases.length ? `<table><thead><tr><th>Zeit</th><th>Spieler</th><th>Verstoß</th><th>Details</th><th class="num">Bußgeld</th></tr></thead><tbody>
    ${S.cases.map((c) => `<tr><td>${when(c.ts)}</td><td>${player(c.name)}</td><td>${esc(c.text)}</td><td>${esc(c.detail)}</td><td class="num">${c.fine ? eur(c.fine) : 'Verwarnung'}</td></tr>`).join('')}</tbody></table>`
    : emptyArt('shield', 'Keine Verfahren – alle halten sich an die Regeln.', { size: 'sm' });
}

// ---------------------------------------------------------------- Nachrichten-Reiter: Filter, gebündelte Kursunterbrechungen, gekürzte Liste
const NEWS_CAP = 20;   // Zeilen (ein Block Kursunterbrechungen zählt als eine)
let newsF = 'all', newsAll = false;
const newsMine = () => new Set([...(S.portfolio?.positions ?? []).filter((x) => x.qty).map((x) => x.symbol), ...(S.portfolio?.watch ?? [])]);
const newsHits = (n, mine) => (n.symbol && mine.has(n.symbol)) || (n.affected ?? []).some((x) => mine.has(x));
const isHalt = (n) => /^halt-/.test(String(n.id ?? ''));
/** Meldungen nach Filter, höchstens NEWS_CAP (außer „Alle anzeigen“); drei und mehr Kursunterbrechungen in Folge als ein aufklappbarer Block */
function newsFeedHtml() {
  const all = S.news ?? [];
  if (!all.length) return emptyArt('news', 'Noch keine Nachrichten – die ersten Meldungen kommen mit dem Handel.', { size: 'sm', cls: 'pg-none' });
  const mine = loggedIn() ? newsMine() : new Set();
  const counts = new Map();
  for (const n of all) { const k = newsCat(n); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const cats = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
  if (newsF !== 'all' && newsF !== 'mine' && !counts.has(newsF)) newsF = 'all';
  const nMine = all.filter((n) => newsHits(n, mine)).length;
  const opts = [['all', 'Alle', all.length], ...(mine.size ? [['mine', 'Meine Werte', nMine]] : []), ...cats.map((k) => [k, NEWS_CATS[k]?.label ?? k, counts.get(k)])];
  const filt = `<div class="nw-filter" role="group" aria-label="Nachrichten filtern">${opts.map(([k, l, c]) => `<button type="button" class="nw-f" data-act="newsF" data-f="${esc(k)}" aria-pressed="${k === newsF}">${esc(l)} <small>${int(c)}</small></button>`).join('')}</div>`;
  const list = all.filter((n) => newsF === 'all' || (newsF === 'mine' ? newsHits(n, mine) : newsCat(n) === newsF));
  // Einheiten: einzelne Meldung oder Block aus drei und mehr Kursunterbrechungen in Folge (zählt als eine Zeile)
  const units = [];
  for (let i = 0; i < list.length;) {
    let j = i;
    while (j < list.length && isHalt(list[j])) j++;
    if (j - i >= 3) { units.push(list.slice(i, j)); i = j; } else if (j > i) { for (const n of list.slice(i, j)) units.push(n); i = j; } else units.push(list[i++]);
  }
  const cap = matchMedia('(max-width: 760px)').matches ? 12 : NEWS_CAP;   // Handy: kürzer, die Meldungen sind dort mehrzeilig
  const shownU = newsAll ? units : units.slice(0, cap);
  const hidden = units.slice(shownU.length).reduce((a, u) => a + (Array.isArray(u) ? u.length : 1), 0);
  const parts = [];
  let buf = [];
  const pics = newsPlans(shownU.filter((u) => !Array.isArray(u)));   // Vorschaubilder mit Abstand zu den Nachbarn (art/ill.js)
  const flush = () => { if (buf.length) parts.push(newsList(buf, undefined, { pics })); buf = []; };
  for (const u of shownU) {
    if (!Array.isArray(u)) { buf.push(u); continue; }
    flush();
    const syms = [...new Set(u.map((n) => n.symbol).filter(Boolean))];
    parts.push(`<details class="tm-fold nw-halts"><summary>${icon('market', { size: 14 })} ${int(u.length)} Volatilitätsunterbrechungen <small class="muted">${esc(syms.slice(0, 6).join(', '))}${syms.length > 6 ? ` +${int(syms.length - 6)}` : ''}</small></summary><div class="tm-fold-b">${newsList(u)}</div></details>`);
  }
  flush();
  const more = units.length > cap ? `<button type="button" class="td-more nw-more" data-act="newsAll" aria-expanded="${newsAll}">${newsAll ? 'Weniger anzeigen' : `Alle ${int(list.length)} Meldungen anzeigen <span class="muted">(${int(hidden)} weitere)</span>`}</button>` : '';
  return `${filt}${list.length ? parts.join('') : `<p class="muted pg-none">${newsF === 'mine' ? 'Keine aktuellen Meldungen zu deinen Werten.' : 'Keine Meldungen in dieser Rubrik.'}</p>`}${more}`;
}

function renderNews() {
  const tabs = { news: 'Nachrichten', paper: 'Zeitung', events: 'Ereignisse', indices: 'Aktienindizes', macro: 'Konjunktur & Zinsen', energy: 'Energie', former: 'Ehemalige Firmen', cases: 'Börsenaufsicht (WiBaFin)' };
  let body = '';
  if (newsTab === 'news') body = newsFeedHtml();
  else if (newsTab === 'paper') body = paperHtml();
  else if (newsTab === 'events') body = eventsHtml();
  else if (newsTab === 'macro') body = macroHtml(S.market?.macro) + `<div class="mk-tab" id="mkMacro">${mktDocsBlock(['cb', 'minutes'], { title: 'Zentralbank: Pressekonferenz und Protokoll', empty: 'Nach dem nächsten Zinsentscheid erscheint hier die Pressekonferenz, einige Wochen später das Protokoll.' })}</div>`;
  else if (newsTab === 'indices') body = indicesHtml();
  else if (newsTab === 'energy') body = `<div class="en-card">${energyHtml(energyCached())}</div><div class="mk-tab" id="mkEnergy">${mktDocsBlock(['commod'], { title: 'Rohstoff- und Energiebericht', max: 2, empty: 'Der Bericht erscheint einmal je Woche nach Handelsschluss der Rohstoffe.' })}</div>`;
  else if (newsTab === 'former') body = formerHtml(S.former);
  else body = `<div class="mk-tab" id="mkBafin">${mktDocsBlock(['bafin'], { title: 'Bescheide der WiBaFin', max: 3, empty: 'Noch keine Bescheide – die Aufsicht berichtet über Manipulations- und Insiderfälle.' })}</div>${casesHtml()}`;
  patch($('#v-news'), `<div class="page"><div class="card">
    <div class="tabs" role="tablist" aria-label="Nachrichten">${Object.entries(tabs).map(([k, v]) => `<button type="button" role="tab" data-act="newsTab" data-tab="${k}" data-k="nt-${k}" aria-selected="${k === newsTab}">${esc(v)}</button>`).join('')}</div>
    <div class="body" role="tabpanel">${newsTab === 'news' ? `<p class="tk-reopen">${tickerToggleHtml()}</p>` : ''}${body}</div></div></div>`);
  if (newsTab === 'macro') paintMacro(S.market?.macro);
  if (newsTab === 'indices') paintIndex();
  if (newsTab === 'energy') { paintEnergy(energyCached()); loadEnergy(() => { if (S.view === 'news' && newsTab === 'energy') renderNews(); }); }
}

export function initInfo() {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'reloadTermine') loadTermine();
    else if (a.dataset.act === 'tmJump') jumpTo(a.dataset.to);
    else if (a.dataset.act === 'calF') {
      calF = CAL_F.some(([k]) => k === a.dataset.f) ? a.dataset.f : 'all';
      renderTermine();
      if (a.closest('#planCard')) jumpTo('calCard');
    }
    else if (a.dataset.act === 'calSub') openSettings({ section: 'kalender' });
    else if (a.dataset.act === 'ipoCancel') ipoSubscribe(a.dataset.id, 0);
    else if (a.dataset.act === 'alertsEdit') openAlerts();
    else if (a.dataset.act === 'alertDel') {
      try { await request('alertDel', { id: a.dataset.id }); toast('Kursalarm gelöscht.', 'ok'); } catch (err) { toast(err.message, 'err'); }
      loadPlan();
    }
    else if (a.dataset.act === 'tip') {
      const label = a.textContent.trim();
      try { await request('predictTip', { id: a.dataset.id, choice: a.dataset.c, conf: Number(a.dataset.lvl) || 2 }); toast(`Tipp abgegeben: „${label.replace(/\s*[+−±][\d.,]+\/[+−±][\d.,]+$/, '')}“ – bis zum Stichtag änderbar.`, 'ok', { title: 'Tippspiel' }); } catch (err) { toast(err.message, 'err'); }
      loadPredict();
    }
    else if (a.dataset.act === 'tipLvl') {
      // Sicherheit wählen; ist schon getippt, gilt sie sofort für den Tipp
      const lvl = Number(a.dataset.lvl) || 2;
      tipLvl.set(a.dataset.id, lvl);
      const q = S.predict?.open?.find((x) => x.id === a.dataset.id);
      if (q?.mine) { try { await request('predictTip', { id: q.id, choice: q.mine, conf: lvl }); } catch (err) { toast(err.message, 'err'); } }
      loadPredict();
    }
    else if (a.dataset.act === 'idxSel') loadIndex(a.dataset.id);
    else if (a.dataset.act === 'newsF') { newsF = a.dataset.f; newsAll = false; renderNews(); }
    else if (a.dataset.act === 'newsAll') { newsAll = !newsAll; renderNews(); }
    else if (a.dataset.act === 'formerOpen') showDelisted(a.dataset.sym);
    else if (a.dataset.act === 'newsTab') {
      newsTab = a.dataset.tab;
      if (newsTab === 'indices') loadIndex(idxSel);
      if (newsTab === 'cases') { try { S.cases = (await request('regulator')).cases; } catch (err) { toast(err.message, 'err'); } }
      if (newsTab === 'former') loadFormer();
      if (newsTab === 'paper') loadPaper();
      renderNews();
    }
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('.agm-form');
    if (!f) return;
    e.preventDefault();
    const choices = {};
    for (const r of f.querySelectorAll('input[type=radio]:checked')) choices[r.dataset.item] = r.value;
    if (!Object.keys(choices).length) { toast('Bitte mindestens einen Punkt abstimmen.', 'err'); return; }
    const n = Object.keys(choices).length;
    try { if (await agmVoteAck(f.dataset.id, choices)) toast(`Stimme gezählt – ${int(n)} Tagesordnungspunkt${n === 1 ? '' : 'e'} abgestimmt.`, 'ok', { title: 'Hauptversammlung' }); } catch (err) { toast(err.message, 'err'); }
    loadAgm();
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('.ipo-form');
    if (!f) return;
    e.preventDefault();
    const q = Math.floor(Number(f.querySelector('input').value));
    if (!(q >= 0)) { toast('Bitte eine Stückzahl angeben.', 'err'); return; }
    ipoSubscribe(f.dataset.id, q);
  });
  on('predict', () => { loadPredict(); });
  on('alert', () => { if (S.view === 'termine') loadPlan(); });
  document.addEventListener('wibo:alerts', () => { if (S.view === 'termine') loadPlan(); });
  on('predictResult', (m) => toast(m.ok ? `Richtig getippt (${m.conf ?? 'normal'}): ${sgnPts(m.pts)}\u00a0Punkte${m.streak > 1 ? ` · Serie ${m.streak}` : ''}` : `Tipp daneben (${m.conf ?? 'normal'}): ${sgnPts(m.pts ?? 0)}\u00a0Punkte`, m.ok ? 'ok' : 'info', { title: 'Tippspiel', ms: 4500 }));
  on('agm', (m) => {
    if (m.agm?.status === 'done' && noticeOk('corporate')) toast(`Hauptversammlung ${m.agm.symbol}: ${m.agm.results.map((r) => `${r.title} ${r.ok ? 'angenommen' : 'abgelehnt'}`).join(', ')}`, 'info', { title: 'Abstimmungsergebnis', ms: 7000 });
    loadAgm();
  });
  on('delisted', () => { S.former = null; if (S.view === 'news' && newsTab === 'former') loadFormer(); });
  on('ipo', (m) => {
    if (m.ipo?.status === 'signup' && !S.ipo?.pending?.some((x) => x.id === m.ipo.id) && noticeOk('corporate')) toast(`${m.ipo.name} geht an die Börse – Zeichnung bis ${dayLbl(m.ipo.closeDay)}.`, 'gold', { title: 'Neuer Börsengang' });
    loadIpo();
  });
  sub('news events', () => { if (S.view === 'news' && newsTab !== 'macro' && newsTab !== 'paper') renderNews(); });
  initPress({ render: renderNews, isOpen: () => S.view === 'news' && newsTab === 'paper' });
  initMktAi();
  initNpcPress();
  initNpcDesk();
  initNewsRead();
  initAgmSocial(loadAgm);
  sub('mktdocs', () => { if (S.view === 'news' && ['macro', 'energy', 'cases'].includes(newsTab)) renderNews(); });
  sub('market', () => { if (S.view === 'news' && (newsTab === 'macro' || newsTab === 'indices' || newsTab === 'energy')) renderNews(); });
}
/** Ehemalige Firmen laden (beim Öffnen des Reiters und nach einem Rückzug von der Börse) */
async function loadFormer() {
  try { S.former = (await request('formerList')).former; } catch (err) { toast(err.message, 'err'); S.former = S.former ?? { list: [] }; }
  if (S.view === 'news' && newsTab === 'former') renderNews();
}
/** Zu einer Karte der Termine-Seite springen (Sprungmarken, „In der Agenda zeigen“) */
function jumpTo(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
export const showTermine = () => { renderTermine(); loadTermine(); };
export const showNews = renderNews;
/** Von außen (Marktliste) direkt die Indexansicht öffnen */
/** Von außen direkt die Börsenzeitung öffnen */
export function showPaper() { newsTab = 'paper'; renderNews(); loadPaper(); }
export function showIndex(id) { newsTab = 'indices'; loadIndex(id); renderNews(); }
export { macroHtml };
