// Termine & Morgenbriefing, Nachrichten, Ereignisse, Konjunktur und Börsenaufsicht.
import { S, sub, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, gl } from './ui.js';
import { newsList } from './trade.js';
import { paint, lineChart, curveChart } from './charts.js';
import { esc, $, int, num, eur, pct, chg, frac, dirCls, arrow, countdown, now, when, wdDate, time, ago, patch, player } from './util.js';

const KIND = {
  earnings: ['📊', 'Quartalszahlen'], exdiv: ['💶', 'Ex-Dividende'], macro: ['📈', 'Konjunktur'], cb: ['🏦', 'Zentralbank'],
  bill: ['🏛️', 'Parlament'], law: ['📜', 'Gesetz'], auction: ['🔔', 'Auktion'], season: ['🏁', 'Saison'],
  corporate: ['🤝', 'Unternehmen'], election: ['🗳️', 'Wahl'],
};
let newsTab = 'news';

function calendarHtml(cal) {
  if (!cal) return '<p class="muted">Lade Kalender …</p>';
  const groups = new Map();
  // Im Turbo-Modus liegen viele Handelstage an einem Kalendertag → nach Handelstagen gruppieren
  const byDay = !!S.market?.turbo;
  const today = new Date(now()).toDateString();
  const keyOf = (it) => (byDay && Number.isFinite(it.dayIn) ? `d${Math.max(0, it.dayIn)}` : new Date(it.ts).toDateString() === today && byDay ? 'd0' : new Date(it.ts).toDateString());
  for (const it of cal.items) {
    const k = keyOf(it);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const label = (k, items) => {
    if (k === today || k === 'd0') return byDay ? `Heute · Handelstag ${int(S.market?.day ?? 0)}` : 'Heute';
    if (k === 'd1') return 'Nächster Handelstag';
    if (k.startsWith('d')) return `In ${int(Number(k.slice(1)))} Handelstagen`;
    return wdDate(items[0].ts);
  };
  return [...groups.entries()].map(([k, items]) => `<h3 class="h4">${esc(label(k, items))}</h3>
    <ul class="cal">${items.map((i) => `<li class="k-${esc(i.kind)} ${i.ts < now() ? 'past' : ''}"><span class="ic" aria-hidden="true">${KIND[i.kind]?.[0] ?? '•'}</span>
      <time datetime="${new Date(i.ts).toISOString()}">${time(i.ts)}</time>
      <div><b>${i.symbol ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(i.symbol)}">${esc(i.title)}</button>` : esc(i.title)}</b>
      <small class="muted block">${esc(i.kind === 'exdiv' && /Kupon/.test(i.title) ? 'Kupon' : KIND[i.kind]?.[1] ?? i.kind)}${i.detail ? ` · ${esc(i.detail)}` : ''}${Number.isFinite(i.dayIn) && i.dayIn > 0 && !byDay ? ` · in ${int(i.dayIn)} ${i.dayIn === 1 ? 'Handelstag' : 'Handelstagen'}` : ''}${i.ts > now() ? ` · in ${countdown(i.ts - now())}` : ''}</small></div></li>`).join('')}</ul>`).join('') || '<p class="muted">Keine Termine.</p>';
}

/** Szenario der Saison als Karte */
function scenarioHtml(sc) {
  if (!sc) return '';
  return `<div class="scenario ${sc.id === 'normal' ? 'calm' : ''}"><small>${gl('Szenario')} dieser Saison</small><b>${esc(sc.title)}</b><p>${esc(sc.desc)}</p></div>`;
}

/** Regierungszusammenfassung aus market.politics */
function govLine(po) {
  if (!po) return '';
  return `<p class="gov-line">🏛️ Regierung <b>${esc(po.coalition?.length ? po.coalition.join('/') : 'ohne Mehrheit')}</b> · ${gl('Rating')} <b>${esc(po.rating ?? '–')}</b>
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
  return `${scenarioHtml(S.market?.season?.scenario)}${govLine(S.market?.politics)}
  <div class="grid2">
  <div>
  <h3 class="h4">Konjunktur</h3>
  <dl class="kv">
    <dt>Leitzins</dt><dd>${num(m.rate, 2)} %</dd>
    <dt>Inflation</dt><dd>${num(m.inflation, 1)} % <span class="muted small">(Ziel ${num(m.targets?.inflation, 1)} %)</span></dd>
    <dt>BIP-Wachstum</dt><dd>${num(m.gdp, 1)} %</dd>
    <dt>Arbeitslosigkeit</dt><dd>${num(m.unemployment, 1)} %</dd>
    <dt>Marktstimmung</dt><dd class="${dirCls(m.sentiment)}">${arrow(m.sentiment)} ${num(m.sentiment * 100, 0)}</dd>
    ${m.releasedAt ? `<dt>Letzte Daten</dt><dd>${when(m.releasedAt)}</dd>` : ''}
    ${ld ? `<dt>Letzter Zinsentscheid</dt><dd>${ld.decision > 0 ? '+' : ''}${num(ld.decision * 100, 0)} Bp. → ${num(ld.rate, 2)} %</dd>` : ''}
  </dl>
  ${probs.length ? `<h3 class="h4">Zentralbank – Markterwartung ${m.cbAt ? `(Sitzung ${when(m.cbAt)})` : ''}</h3>
    <div class="probs">${probs.map(([k, v]) => `<div class="prob"><span>${k > 0 ? '+' : ''}${num(k * 100, 0)} Bp.</span><div class="meter"><div style="width:${(v * 100).toFixed(0)}%"></div></div><b class="num">${frac(v, 0)}</b></div>`).join('')}</div>` : ''}
  <h3 class="h4">Frühindikatoren</h3>
  ${indicatorsHtml(m.indicators)}
  </div>
  <div>
  <h3 class="h4">${gl('Zinskurve')} Wiborien</h3>
  ${cv ? `<div class="chart-wrap mini"><canvas id="macroCurve" role="img" aria-label="Zinskurve: 2 Jahre ${num(cv.y2, 2)} Prozent, 10 Jahre ${num(cv.y10, 2)} Prozent"></canvas></div>
    <p class="small">2 J. <b>${num(cv.y2, 2)} %</b> · 10 J. <b>${num(cv.y10, 2)} %</b> · Abstand <b>${num(cv.spread * 100, 0)} Bp.</b> ${cv.inverted ? '<span class="badge-s halt">invertiert – Rezessionssignal</span>' : '<span class="badge-s div">normal</span>'}</p>
    <p class="muted small">${gl('Risikoaufschlag')} ${num(cv.riskPremium, 2)} Pp. · Auslandszins ${num(cv.foreignRate, 2)} % · langfristiges Niveau ${num(cv.longNeutral, 2)} %.
      <button type="button" class="linkish" data-act="sym" data-sym="WIB2">WIB2</button> · <button type="button" class="linkish" data-act="sym" data-sym="WIB10">WIB10</button></p>` : '<p class="muted">Keine Daten.</p>'}
  </div></div>`;
}

/** Diagramme in einer gerenderten Makro-Ansicht zeichnen */
function paintMacro(m) {
  if (!m) return;
  paint($('#macroCurve'), curveChart(m.curve));
  const h = m.indicators?.history ?? [];
  paint($('#pmiChart'), lineChart([{ name: 'Einkaufsmanagerindex', points: h.map((x) => ({ x: x.day, y: x.pmi })) }], {
    hlines: [{ y: 50, label: '50 = Stagnation' }], yMin: 48, yMax: 52, yFmt: (v, st) => num(v, st < 1 ? 1 : 0), xFmt: (d) => `Tag ${d}`, empty: 'Noch kein Verlauf', hoverFmt: (p) => `Tag ${p.x}: ${num(p.y, 1)}`,
  }));
}

function briefingHtml(b) {
  if (!b) return '<p class="muted">Lade Briefing …</p>';
  const pa = b.parliament;
  const gvb = b.government;
  return `${scenarioHtml(b.scenario)}
    ${gvb ? `<p class="gov-line">🏛️ Regierung <b>${esc(gvb.coalition?.parties?.map((id) => S.government?.parties?.find((p) => p.id === id)?.short ?? id.toUpperCase()).join('/') ?? 'ohne Mehrheit')}</b>${gvb.coalition?.head ? ` (Regierungschef/in ${esc(gvb.coalition.head)})` : ''} · ${gl('Rating')} <b>${esc(gvb.rating ?? '–')}</b>${gvb.election ? ` · Wahl ${when(gvb.election)}` : ''}</p>` : ''}
    <p class="lead">${esc(b.phaseText)} · WIBO-10 <b class="num">${num(b.index?.value, 0)}</b> ${chg(b.index?.change ?? 0)}${b.reportingSeason ? ' · <span class="badge-s earn">Berichtssaison</span>' : ''}</p>
    ${b.holdings?.length ? `<h3 class="h4">Deine Positionen</h3><table><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Kurs</th><th class="num">Vortag</th><th class="num">Indikativ</th><th class="num">Änd.</th></tr></thead><tbody>
      ${b.holdings.map((h) => `<tr><td><button type="button" class="linkish" data-act="sym" data-sym="${esc(h.symbol)}">${esc(h.symbol)}</button></td><td class="num">${int(h.qty)}</td><td class="num">${num(h.last)}</td><td class="num">${num(h.prevClose)}</td><td class="num">${h.indicative ? num(h.indicative) : '–'}</td><td class="num">${chg(h.indicative ? (h.indicative / h.prevClose - 1) * 100 : h.change)}</td></tr>`).join('')}</tbody></table>`
      : (loggedIn() ? '<p class="muted">Keine offenen Positionen.</p>' : '')}
    <h3 class="h4">Heute wichtig</h3>
    ${b.today?.length ? `<ul class="plain">${b.today.map((i) => `<li>${KIND[i.kind]?.[0] ?? '•'} ${time(i.ts)} – ${esc(i.title)}${i.detail ? ` <span class="muted">(${esc(i.detail)})</span>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Keine Termine heute.</p>'}
    ${pa?.bill ? `<h3 class="h4">Parlament</h3><p>${esc(pa.bill.title)} – Markt erwartet <b>${frac(pa.probability, 0)}</b> für das Inkrafttreten, Abstimmung endet ${when(pa.endsAt)}. <button type="button" class="linkish" data-act="view" data-view="parlament">Zur Abstimmung</button></p>`
      : pa?.pipeline?.length ? `<h3 class="h4">Parlament</h3><p>${int(pa.pipeline.length)} Vorlage(n) im Verfahren, z. B. „${esc(pa.pipeline[0].bill.title)}“ (${esc(pa.pipeline[0].stageLabel)}). <button type="button" class="linkish" data-act="view" data-view="parlament">Zur Gesetzgebung</button></p>` : ''}
    ${b.curve ? `<h3 class="h4">Zinsen &amp; Märkte</h3><p class="small">Rendite 2 J. <b>${num(b.curve.y2, 2)} %</b> · 10 J. <b>${num(b.curve.y10, 2)} %</b>${b.curve.inverted ? ' <span class="badge-s halt">Kurve invertiert</span>' : ''}</p>
      ${b.assets?.length ? `<div class="chips">${b.assets.map((x) => `<button type="button" class="chip linkchip" data-act="sym" data-sym="${esc(x.symbol)}">${esc(x.symbol)} ${num(x.last)} ${chg(x.change)}</button>`).join('')}</div>` : ''}` : ''}
    <h3 class="h4">Was seit Handelsschluss passiert ist</h3>${newsList(b.news, 'Keine neuen Meldungen seit dem letzten Handelsschluss.')}`;
}

// ================================================================ Börsengänge
const IPO_STATUS = { listed: ['badge-s div', 'notiert'], cancelled: ['badge-s halt', 'abgesagt'], signup: ['badge-s auction', 'Zeichnung'] };
function ipoHtml(v) {
  if (!v) return '<p class="muted">Lade …</p>';
  const open = v.pending.map((x) => `<article class="ipo">
      <h3 class="h4">${esc(x.name)} <span class="muted">(${esc(x.symbol)}) · ${esc(x.sectorName ?? x.sector)}</span> <span class="badge-s auction">Zeichnung bis Tag ${int(x.closeDay)}</span></h3>
      <p class="small">${esc(x.desc)} Sitz: ${esc(x.hq)}, gegründet ${esc(x.founded)}, ${int(x.employees)} Beschäftigte.</p>
      ${x.news ? `<p class="small muted">Anlass: eine echte Meldung – „${esc(x.news)}“. Das Unternehmen in Wiborien ist frei erfunden.</p>` : ''}
      <dl class="kv-row">
        <div><dt>Preisspanne</dt><dd class="num">${num(x.lo)}–${num(x.hi)} €</dd></div>
        <div><dt>Angebot</dt><dd class="num">${int(x.offered)} St.</dd></div>
        <div><dt>Wachstum erwartet</dt><dd class="num">${frac(x.growth, 0)}</dd></div>
        <div><dt>Dividende</dt><dd>${x.payout > 0 ? 'geplant' : 'keine'}</dd></div>
        <div><dt>Zeichner</dt><dd class="num">${int(x.subscribers)}</dd></div>
      </dl>
      ${loggedIn() ? `<form class="ipo-form row-form" data-id="${esc(x.id)}">
        <div class="field"><label for="ipoQ-${esc(x.id)}">Stückzahl zeichnen</label><input id="ipoQ-${esc(x.id)}" data-k="ipoQ-${esc(x.id)}" type="number" inputmode="numeric" min="0" step="1" value="${x.mine || ''}" placeholder="z. B. 100"></div>
        <button type="submit" class="btn small">${x.mine ? 'Zeichnung ändern' : 'Zeichnen'}</button>
        ${x.mine ? `<button type="button" class="btn ghost small" data-act="ipoCancel" data-id="${esc(x.id)}">Zurückziehen</button>` : ''}
      </form>
      <p class="muted small">${x.mine ? `Du hast <b>${int(x.mine)}</b> Aktien gezeichnet. ` : ''}Bis zur Zuteilung wird der Höchstpreis als Kaufkraft reserviert. Bei Überzeichnung wird anteilig zugeteilt; ist die Nachfrage zu gering, wird der Börsengang abgesagt.</p>` : '<p class="muted small">Zum Zeichnen bitte anmelden.</p>'}
    </article>`).join('');
  const hist = v.history.length ? `<h3 class="h4">Zuletzt</h3><ul class="plain">${v.history.map((h) => {
    const [cls, lbl] = IPO_STATUS[h.status] ?? ['badge-s', h.status];
    return `<li><span class="${cls}">${lbl}</span> ${h.status === 'listed' ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(h.symbol)}">${esc(h.name)} (${esc(h.symbol)})</button> – Ausgabepreis ${num(h.price)} €` : esc(h.name)}${h.ratio !== null ? ` · ${num(h.ratio, 1)}-fach gezeichnet` : ''}</li>`;
  }).join('')}</ul>` : '';
  return (open || '<p class="muted">Gerade läuft keine Zeichnung. Neue Börsengänge werden in den Nachrichten angekündigt – manchmal ausgelöst durch echte Meldungen.</p>') + hist;
}

async function loadTermine() {
  try {
    const [c, b, i] = await Promise.all([request('calendar'), request('briefing'), request('ipoList')]);
    S.calendar = c.calendar; S.briefing = b.briefing; S.ipo = i.ipo;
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

function renderTermine() {
  patch($('#v-termine'), `<div class="grid2 page">
    <div class="card span2" id="ipoCard"><h2 class="card-h">Börsengänge</h2><div class="body">${ipoHtml(S.ipo)}</div></div>
    <div class="card"><h2 class="card-h">Morgenbriefing <button type="button" class="btn ghost small" data-act="reloadTermine">Aktualisieren</button></h2><div class="body">${briefingHtml(S.briefing)}</div></div>
    <div class="card"><h2 class="card-h">Ereigniskalender ${S.calendar?.reportingSeason ? '<span class="badge-s earn">Berichtssaison</span>' : ''}</h2><div class="body">${calendarHtml(S.calendar)}</div></div>
  </div>`);
}

function eventsHtml() {
  const ICON = { market: '🔔', policy: '🏛️', politics: '🗳️', corporate: '🤝', macro: '📈', battle: '⚔️', achievement: '🏅', regulator: '⚖️', player: '👋', season: '🏁', admin: '🛠️' };
  return S.events.length ? `<ul class="events">${S.events.slice(0, 80).map((e) => `<li><span class="ic" aria-hidden="true">${ICON[e.kind] ?? '•'}</span><span class="muted">${time(e.ts)}</span> ${esc(e.text)}</li>`).join('')}</ul>` : '<p class="muted">Noch keine Ereignisse.</p>';
}

function casesHtml() {
  if (!S.cases) return '<p class="muted">Lade …</p>';
  return S.cases.length ? `<table><thead><tr><th>Zeit</th><th>Spieler</th><th>Verstoß</th><th>Details</th><th class="num">Bußgeld</th></tr></thead><tbody>
    ${S.cases.map((c) => `<tr><td>${when(c.ts)}</td><td>${player(c.name)}</td><td>${esc(c.text)}</td><td>${esc(c.detail)}</td><td class="num">${c.fine ? eur(c.fine) : 'Verwarnung'}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">Keine Verfahren – alle halten sich an die Regeln.</p>';
}

function renderNews() {
  const tabs = { news: 'Nachrichten', events: 'Ereignisse', macro: 'Konjunktur & Zinsen', cases: 'Börsenaufsicht (WiBaFin)' };
  let body = '';
  if (newsTab === 'news') body = newsList(S.news, 'Noch keine Nachrichten.');
  else if (newsTab === 'events') body = eventsHtml();
  else if (newsTab === 'macro') body = macroHtml(S.market?.macro);
  else body = casesHtml();
  patch($('#v-news'), `<div class="page"><div class="card">
    <div class="tabs" role="tablist" aria-label="Nachrichten">${Object.entries(tabs).map(([k, v]) => `<button type="button" role="tab" data-act="newsTab" data-tab="${k}" data-k="nt-${k}" aria-selected="${k === newsTab}">${esc(v)}</button>`).join('')}</div>
    <div class="body" role="tabpanel">${body}</div></div></div>`);
  if (newsTab === 'macro') paintMacro(S.market?.macro);
}

export function initInfo() {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'reloadTermine') loadTermine();
    else if (a.dataset.act === 'ipoCancel') ipoSubscribe(a.dataset.id, 0);
    else if (a.dataset.act === 'newsTab') {
      newsTab = a.dataset.tab;
      if (newsTab === 'cases') { try { S.cases = (await request('regulator')).cases; } catch (err) { toast(err.message, 'err'); } }
      renderNews();
    }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('.ipo-form');
    if (!f) return;
    e.preventDefault();
    const q = Math.floor(Number(f.querySelector('input').value));
    if (!(q >= 0)) { toast('Bitte eine Stückzahl angeben.', 'err'); return; }
    ipoSubscribe(f.dataset.id, q);
  });
  on('ipo', (m) => {
    if (m.ipo?.status === 'signup' && !S.ipo?.pending?.some((x) => x.id === m.ipo.id)) toast(`${m.ipo.name} geht an die Börse – Zeichnung bis Handelstag ${m.ipo.closeDay}.`, 'gold', { title: 'Neuer Börsengang' });
    loadIpo();
  });
  sub('news events', () => { if (S.view === 'news' && newsTab !== 'macro') renderNews(); });
  sub('market', () => { if (S.view === 'news' && newsTab === 'macro') renderNews(); });
}
export const showTermine = () => { renderTermine(); loadTermine(); };
export const showNews = renderNews;
export { macroHtml };
