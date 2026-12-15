// Hebelprodukte (Optionsscheine und Turbos des Emittenten): Reiter „Hebelprodukte“ auf der Kursseite, Orderticket
// als Dialog, Depot-Gruppe und Meldungen zu Knock-out und Verfall. Gehandelt wird sofort zu Geld/Brief des Emittenten.
import { S, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, ask, openModal, gl, browserNotify } from './ui.js';
import { esc, num, int, eur, chg, chgEur, patch, store } from './util.js';
import { dayLbl } from './days.js';
import { unlNoteHtml } from './unlockui.js';
import { accBandHtml, accShort, accLong, multiAcc } from './acct.js';   // Kontoband: in welchem Depot gehandelt wird

const KIND = { call: 'Call', put: 'Put', long: 'Turbo Long', short: 'Turbo Short' };
const KIND_LONG = { call: 'Optionsschein (Call)', put: 'Optionsschein (Put)', long: 'Turbo-Zertifikat Long (Knock-out)', short: 'Turbo-Zertifikat Short (Knock-out)' };
const IDX = 'WIBO10';
export const RISK_TEXT = 'Totalverlust möglich, Zeitwert schmilzt täglich, Knock-out kann jederzeit eintreten.';
const n3 = (x) => num(x, 3);
const isW = (k) => k === 'call' || k === 'put';
const uName = (u) => (u === IDX ? 'WIBO-10' : u);

// ---------------------------------------------------------------- Zustand des Reiters
let data = null;          // Antwort von „derivs“
let loadingKey = '';
let lastLoad = 0;
let tabEl = null;
/** Reiter „Hebelprodukte“ gerade gewählt? Der Bereich #sTabBody gehört allen Reitern – sonst überschreibt das Auffrischen einen anderen Reiter */
const tabOn = () => !!tabEl && document.contains(tabEl) && (tabEl.id !== 'sTabBody' || document.querySelector('#sTabs [data-stab="derivs"]')?.getAttribute('aria-selected') === 'true');
let useIndex = false;     // Basiswert-Umschalter: Indexprodukte statt des gewählten Werts
let ack = false;          // Risikohinweis bestätigt (Server merkt es sich)
const F = { kind: store.get('dKind', 'all'), tenor: 'all', lev: 'all', sort: store.get('dSort', ''), dir: 1 };
let reveal = !!store.get('dReveal', false);   // Einsteiger-Modus: Produkte erst nach Hinweis zeigen
const CAP = 12;           // Zeilen in der Produktliste, Rest über „Alle … anzeigen“
let showAll = '';         // Basiswert und Filter, für die gerade die ganze Liste offen ist
const SORTS = [['', 'Standard'], ['name', 'Produkt'], ['exp', 'Fälligkeit / KO'], ['lev', 'Hebel'], ['bid', 'Geld'], ['ask', 'Brief'], ['delta', 'Delta'], ['theta', 'Theta/Tag']];
const allKey = () => `${curU()}|${F.kind}|${F.tenor}|${F.lev}`;

const curU = () => (useIndex ? IDX : S.symbol);

async function load(force = false) {
  const u = curU();
  const key = `${u}`;
  if (!force && loadingKey === key && Date.now() - lastLoad < 1500) return;
  loadingKey = key; lastLoad = Date.now();
  try {
    const r = await request('derivs', { symbol: u });
    if (curU() !== u) return;
    data = r.derivs;
    if (data.ack) ack = true;
    if (tabOn()) renderDerivTab(tabEl, { fetch: false });
  } catch (e) { if (!/Verbindung/.test(e.message)) toast(e.message, 'err'); }
}

const fmtExp = (x) => dayLbl(x.expDay);
const levBand = (l) => (!Number.isFinite(l) ? 'all' : l <= 5 ? 'lo' : l <= 10 ? 'mid' : 'hi');

function rowsOf(items) {
  let list = items.filter((x) => (F.kind === 'all' || x.kind === F.kind) && (F.tenor === 'all' || x.tenor === F.tenor || (!isW(x.kind) && F.tenor === 'all')) && (F.lev === 'all' || levBand(x.lev) === F.lev));
  if (F.tenor !== 'all') list = list.filter((x) => isW(x.kind));
  const key = {
    name: (x) => `${x.kind}|${String(x.strike).padStart(12, '0')}`, strike: (x) => x.strike, exp: (x) => (isW(x.kind) ? x.daysLeft : 1e9 - (x.dist ?? 0)),
    lev: (x) => x.lev ?? 0, bid: (x) => x.bid, ask: (x) => x.ask, delta: (x) => x.delta, theta: (x) => x.theta ?? 0,
  }[F.sort];
  if (key) list = [...list].sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * F.dir);
  else list = [...list].sort((a, b) => (b.held ? 1 : 0) - (a.held ? 1 : 0));   // ohne Sortierung: eigene Scheine zuerst
  return list;
}

const th = (k, label, cls = '') => `<th scope="col" class="${cls}"><button type="button" class="th-sort" data-dsort="${k}" aria-label="Sortieren nach ${esc(label)}">${esc(label)}${F.sort === k ? (F.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;

export function renderDerivTab(el, { fetch = true } = {}) {
  tabEl = el;
  const t = S.tickerMap.get(S.symbol);
  if (fetch && (!data || data.u !== curU() || Date.now() - lastLoad > 3000)) load();
  const explain = `${unlNoteHtml('derivs')}<p class="small muted d-explain">Optionsscheine und Turbo-Zertifikate der <b>Wiborischen Handelsbank</b>. Du handelst direkt mit dem Emittenten zu Geld- und Briefkurs – sofort, ohne Orderbuch. Ein ${gl('Call')} gewinnt bei steigendem, ein ${gl('Put')} bei fallendem Kurs; ein ${gl('Turbo')} folgt dem Basiswert mit Hebel, verfällt aber sofort wertlos, wenn der Basiswert die ${gl('Knock-out')}-Schwelle berührt. Die Kurse der Scheine bewegen sich mit dem Basiswert – warum er sich bewegt, steht im ersten Reiter.</p>`;
  if (S.simple && !reveal) {
    patch(el, `<div class="d-warn banner-in down-b" role="note"><b>Hebelprodukte – nur für Fortgeschrittene.</b> ${esc(RISK_TEXT)} Im Einsteiger-Modus sind sie ausgeblendet.
      <div class="btn-row"><button type="button" class="btn small ghost" data-act="dReveal">Risiko verstanden – anzeigen</button><button type="button" class="btn small ghost" data-book="hebel">Handbuch: Hebelprodukte</button></div></div>${explain}`);
    return;
  }
  const d = data && data.u === curU() ? data : null;
  if (!d) { patch(el, `${explain}<p class="muted">Lade Hebelprodukte …</p>`); return; }
  const idxSwitch = d.indexLink || useIndex ? `<div class="seg mini w-auto d-u" role="group" aria-label="Basiswert">
      <button type="button" data-act="dUse" data-u="sym" aria-pressed="${!useIndex}">${esc(useIndex ? (t?.symbol ?? S.symbol) : uName(d.u))}</button>
      <button type="button" data-act="dUse" data-u="idx" aria-pressed="${useIndex}">WIBO-10</button></div>` : '';
  if (!d.items.length) {
    patch(el, `${idxSwitch}${explain}<p class="muted">Auf ${esc(d.uLabel)} gibt es keine Hebelprodukte. Optionsscheine und Turbos gibt es auf die zehn WIBO-10-Werte, den WIBO-10, Gold und Öl; Turbos zusätzlich auf Erdgas und WiboCoin.</p>
      <button type="button" class="btn small ghost" data-act="dUse" data-u="idx">Produkte auf den WIBO-10 zeigen</button>`);
    return;
  }
  const kinds = [['all', 'Alle'], ...(d.warrants ? [['call', 'Call'], ['put', 'Put']] : []), ...(d.turbos ? [['long', 'Turbo Long'], ['short', 'Turbo Short']] : [])];
  if (!kinds.some(([k]) => k === F.kind)) F.kind = 'all';
  const all = rowsOf(d.items);
  const capped = all.length > CAP + 3 && showAll !== allKey();
  const list = capped ? all.slice(0, CAP) : all;
  const rows = list.map((x) => {
    const w = isW(x.kind);
    const term = w ? `${fmtExp(x)} <small class="muted block">${esc(x.tenor ?? '')} · ${num(x.daysLeft, 1)} T</small>`
      : `KO ${num(x.ko)} <small class="block ${x.dist < 0.03 ? 'down' : 'muted'}">${num((x.dist ?? 0) * 100, 1)} % entfernt</small>`;
    return `<tr class="${x.held ? 'd-held' : ''}">
      <td class="d-prod"><button type="button" class="linkish d-open" data-act="derivOpen" data-id="${esc(x.id)}"><span class="d-k d-${x.kind}">${esc(KIND[x.kind])}</span> <b class="num">${num(x.strike)}</b></button>${x.held ? ` <span class="badge-s div" title="im Depot">${int(x.held)}</span>` : ''}<small class="muted block">${esc(x.id)} · BV ${num(x.ratio, x.ratio < 0.01 ? 3 : 2)}</small></td>
      <td class="d-term" data-l="${w ? 'Fällig' : 'Schwelle'}">${term}</td>
      <td class="num" data-l="Hebel">${x.lev ? num(x.lev, 1) : '–'}</td>
      <td class="num d-px" data-l="Geld">${n3(x.bid)}</td><td class="num d-px" data-l="Brief">${n3(x.ask)}</td>
      <td class="num" data-l="Delta">${w ? num(x.delta, 2) : (x.delta > 0 ? '1' : '−1')}</td>
      <td class="num d-theta" data-l="Theta/Tag">${Number.isFinite(x.theta) ? n3(x.theta) : '–'}</td></tr>`;
  }).join('');
  const tenorSel = d.warrants ? `<label class="d-f"><span>Laufzeit</span><select id="dTenor" data-k="dTenor"><option value="all">alle</option>${d.tenors.map((tn) => `<option value="${tn.key}" ${F.tenor === tn.key ? 'selected' : ''}>${tn.key} (${int(tn.d)} T)</option>`).join('')}</select></label>` : '';
  patch(el, `<div class="d-head">${idxSwitch}<span class="small">${esc(d.uLabel)} <b class="num">${num(d.spot)}</b>${d.u === IDX ? ' Punkte' : ' €'}${d.spotSrc === 'evening' ? ` <span class="badge-s auction" title="Abends und am Wochenende stellt die Bank ihre Kurse an der Mitte des Market Makers im Basiswert (wie Abendquote und vorbörsliche Indikation) – nicht am Schlusskurs. Knock-outs gelten dann ebenfalls an dieser Mitte.">Mitte ${d.u === IDX ? 'aus Abendquoten' : 'Abendquote'}</span>` : ''} · ${gl('Implizite Volatilität', 'Vola')} ${num(d.sigma * 100, 0)} % · Leitzins ${num(d.rate * 100, 2)} %</span></div>
    ${d.closed ? `<div class="banner-in" role="status">${esc(d.closed)}. Kurse sind indikativ.</div>` : ''}
    ${S.simple ? `<div class="banner-in down-b small" role="note"><b>Risiko:</b> ${esc(RISK_TEXT)}</div>` : ''}
    <div class="d-filters">
      <div class="seg mini" role="group" aria-label="Produktart">${kinds.map(([k, l]) => `<button type="button" data-act="dKind" data-kind="${k}" aria-pressed="${F.kind === k}">${esc(l)}</button>`).join('')}</div>
      ${tenorSel}
      <label class="d-f"><span>Hebel</span><select id="dLev" data-k="dLev"><option value="all">alle</option><option value="lo" ${F.lev === 'lo' ? 'selected' : ''}>bis 5</option><option value="mid" ${F.lev === 'mid' ? 'selected' : ''}>5–10</option><option value="hi" ${F.lev === 'hi' ? 'selected' : ''}>über 10</option></select></label>
      <label class="d-f d-sort-m"><span>Sortierung</span><select id="dSortSel" data-k="dSortSel">${SORTS.map(([k, l]) => `<option value="${k}" ${F.sort === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <span class="muted small">${int(all.length)} von ${int(d.items.length)}</span>
    </div>
    <div class="scroll-x"><table class="d-table" aria-label="Hebelprodukte auf ${esc(d.uLabel)}"><thead><tr>
      ${th('name', 'Produkt')}${th('exp', 'Fälligkeit / KO')}${th('lev', 'Hebel', 'num')}${th('bid', 'Geld', 'num')}${th('ask', 'Brief', 'num')}${th('delta', 'Delta', 'num')}${th('theta', 'Theta/Tag', 'num')}
    </tr></thead><tbody>${rows || '<tr><td colspan="7" class="muted">Keine Produkte für diesen Filter.</td></tr>'}</tbody></table></div>
    ${all.length > CAP + 3 ? `<button type="button" class="td-more d-more" data-act="dAll" aria-expanded="${!capped}">${capped ? `Alle ${int(all.length)} anzeigen <span class="muted">(${int(all.length - list.length)} weitere)</span>` : 'Weniger anzeigen'}</button>` : ''}
    <details class="tm-fold d-about" data-k="d-about"><summary>So funktionieren Hebelprodukte <small class="muted">Emittent, Grenzen, Gebühren</small></summary><div class="tm-fold-b">
    ${explain}<p class="muted small">Emittent: ${esc(d.issuer)} · höchstens ${eur(d.limits.maxOrder, 0)} je Order und ${eur(d.limits.maxPerUnderlying, 0)} Einsatz je Basiswert · Gebühren wie bei Aktien · Bewertung im Depot zum Geldkurs.</p></div></details>`);
}

// ---------------------------------------------------------------- Orderticket
let tk = null;    // { el, close, prod, side, qty, account, timer, busy }
let unsure = null;   // { key, cid, ts }: zuletzt gesendete Order ohne sichere Antwort

function scenario(x, q) {
  const u = esc(uName(x.u));
  const unit = x.u === IDX ? ' Punkte' : ' €';
  if (x.kind === 'call') return `Steigt ${u} bis zur Fälligkeit über <b class="num">${num(q.breakEven)}${unit}</b>, verdienst du – sonst Verlust bis zum Totalverlust.`;
  if (x.kind === 'put') return `Fällt ${u} bis zur Fälligkeit unter <b class="num">${num(q.breakEven)}${unit}</b>, verdienst du – sonst Verlust bis zum Totalverlust.`;
  const dir = x.kind === 'long' ? 'Fällt' : 'Steigt';
  return `${dir} ${u} auch nur kurz auf <b class="num">${num(x.ko)}${unit}</b> (Knock-out-Schwelle), verfällt der Turbo sofort wertlos. ${x.kind === 'long' ? 'Steigt' : 'Fällt'} ${u} um 1 %, gewinnt er etwa ${num(q.lev ?? 0, 1)} %.`;
}

function kpis(x) {
  const w = isW(x.kind);
  const unit = x.u === IDX ? ' P.' : ' €';
  const items = w
    ? [['Basispreis', `${num(x.strike)}${unit}`, 'Basispreis'], ['Fälligkeit', `${fmtExp(x)} · ${num(x.daysLeft, 1)} T`, null], ['Bezugsverhältnis', num(x.ratio, x.ratio < 0.01 ? 3 : 2), 'Bezugsverhältnis'],
      ['Hebel (Omega)', num(x.lev, 1), 'Hebel'], ['Delta', num(x.delta, 2), 'Delta'], ['Aufgeld', `${num(x.premiumPct, 1)} %`, 'Aufgeld'],
      ['Break-even', `${num(x.breakEven)}${unit}`, null], ['Theta je Tag', `${n3(x.theta)} €`, 'Theta'], ['Impl. Vola', `${num((x.sigma ?? 0) * 100, 0)} %`, 'Implizite Volatilität']]
    : [['Knock-out', `${num(x.ko)}${unit}`, 'Knock-out'], ['Abstand', `${num((x.dist ?? 0) * 100, 1)} %`, null], ['Bezugsverhältnis', num(x.ratio, x.ratio < 0.01 ? 3 : 2), 'Bezugsverhältnis'],
      ['Hebel', num(x.lev, 1), 'Hebel'], ['Basispreis', `${num(x.strike)}${unit}`, 'Basispreis'], ['Finanzierung je Tag', `${n3(x.theta)} €`, 'Finanzierungskosten'],
      ['Aufgeld', `${num(x.premiumPct, 1)} %`, 'Aufgeld'], ['Break-even', `${num(x.breakEven)}${unit}`, null], ['Laufzeit', 'open end', null]];
  if (x.event) items.push(['Ereignisaufschlag', `+${num(x.event.pct ?? 0, 1)} % <small class="muted">(${n3(x.event.add)} €${x.event.askOnly ? ', nur Brief' : ''})</small>`, 'Ereignisaufschlag']);
  return `<dl class="d-kpis">${items.map(([k, v, g]) => `<div><dt>${g ? gl(g, k) : esc(k)}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>`;
}

/** Termine des Basiswerts, die im Preis stecken (Ereignisaufschlag), mit Hinweis auf den Vola-Crush */
function eventNote(x) {
  const ev = x.event;
  if (!ev?.items?.length) return '';
  const when = (e) => (Number.isFinite(e.day) ? dayLbl(e.day, { wd: true, year: false }) : new Date(e.at).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }));
  const list = ev.items.map((e) => `${esc(e.label)}${e.detail ? ` „${esc(e.detail)}“` : ''} ${esc(when(e))} <span class="muted">(erwarteter Sprung ±${num(e.jumpPct, 1)} %)</span>`).join(' · ');
  const say = ev.askOnly
    ? 'Der Emittent rechnet mit einer Kurslücke über die Knock-out-Schwelle und schlägt sie auf den Briefkurs auf. Der Geldkurs bleibt gleich.'
    : `Der Emittent preist den erwarteten Kurssprung in die Volatilität ein. Nach dem Termin fällt der Aufschlag weg (${gl('Vola-Crush')}): Bewegt sich der Kurs weniger als erwartet, verliert der Schein auch bei richtiger Richtung.`;
  return `<p class="d-event small" role="note"><b>${gl('Ereignisaufschlag', 'Ereignisaufschlag')}:</b> ${list}. ${say}</p>`;
}

function ticketBody() {
  const x = tk.prod;
  const held = x.held ?? 0;
  const side = tk.side;
  const px = side === 'buy' ? x.ask : x.bid;
  const qty = tk.qty;
  const notional = qty * px;
  const fee = notional > 0 ? notional * (S.info?.fees?.taker ?? 0.0005) + (S.info?.fees?.fixed ?? 0.9) : 0;
  const acc = tk.account === 'battle' ? S.battlePortfolio : S.portfolio;
  const avail = acc?.available ?? 0;
  const nn = (v) => `<b class="num">${v}</b>`;
  const rows = [
    [side === 'buy' ? 'Du kaufst' : 'Du verkaufst', `${nn(int(qty))} × ${esc(x.name)}`],
    ['Ausführung', x.status !== 'active' ? 'nicht mehr handelbar' : x.closed ? 'ruht – Basiswert nicht im Handel' : `sofort beim Emittenten, ${nn(`${n3(px)} €`)} (${side === 'buy' ? 'Brief' : 'Geld'})`],
    [side === 'buy' ? 'Kosten' : 'Erlös', qty > 0 && px > 0 ? `${nn(eur(side === 'buy' ? notional + fee : notional - fee))} <span class="muted">inkl. Gebühr</span>` : '–'],
    side === 'buy' ? ['Max. Verlust', qty > 0 ? `${nn(eur(notional + fee))} <span class="muted">(Totalverlust)</span>` : '–'] : ['Danach', held - qty > 0 ? `${nn(int(held - qty))} Stück im Depot` : 'Position geschlossen'],
    side === 'buy' ? ['Kaufkraft', `${nn(eur(Math.max(0, avail - notional - fee)))} <span class="muted">danach</span>`] : ['Bestand', `${nn(int(held))} Stück`],
  ];
  const tooBig = side === 'buy' && notional > (data?.limits?.maxOrder ?? 25000);
  const warn = tooBig ? `Höchstens ${eur(data?.limits?.maxOrder ?? 25000, 0)} je Order.` : side === 'buy' && notional + fee > avail ? 'Nicht genug Kaufkraft.' : side === 'sell' && qty > held ? 'So viele Stück hast du nicht – Leerverkauf ist nicht möglich.' : side === 'sell' && !(x.bid > 0) ? 'Der Schein ist praktisch wertlos: kein Geldkurs. Er wird bei Fälligkeit ausgebucht.' : (!isW(x.kind) && side === 'buy' && (x.dist ?? 1) < 0.005) ? 'Zu nah an der Knock-out-Schwelle – nur noch Verkauf.' : '';
  const lostAcc = tk.account === 'battle' && (!S.battlePortfolio || (tk.accId && S.battlePortfolio.accountId !== tk.accId));
  const band = tk.account !== 'main' || multiAcc() ? accBandHtml(tk.account, { lost: lostAcc }).replace('data-acc="main"', 'data-dacc="main"') : '';
  const accSeg = S.battlePortfolio ? `<div class="seg mini w-auto" role="group" aria-label="Konto"><button type="button" data-dacc="main" aria-pressed="${tk.account === 'main'}">Hauptdepot</button><button type="button" data-dacc="battle" aria-pressed="${tk.account === 'battle'}">Battle-Depot</button></div>` : '';
  return `<div class="d-quote">
      <div><small>Geld</small><b class="num down">${n3(x.bid)} €</b></div><div><small>Brief</small><b class="num up">${n3(x.ask)} €</b></div>
      <div><small>${esc(uName(x.u))}</small><b class="num">${num(x.spot)}</b></div><div><small>Spanne</small><b class="num">${num((x.spread ?? 0) * 100, 1)} %</b></div></div>
    ${kpis(x)}${eventNote(x)}
    ${band}${accSeg}
    <div class="seg side" data-on="${side}" role="group" aria-label="Richtung"><button type="button" data-dside="buy" aria-pressed="${side === 'buy'}">Kaufen</button><button type="button" data-dside="sell" aria-pressed="${side === 'sell'}" ${held ? '' : 'disabled title="Nicht im Depot – Leerverkauf ist nicht möglich"'}>Verkaufen</button></div>
    <div class="row2"><div class="field"><label for="dQty">Stück</label><input id="dQty" data-k="dQty" type="number" inputmode="numeric" min="1" step="1" value="${qty || ''}"></div>
      <div class="field"><span class="lbl-s">Schnell</span><div class="btn-row">${side === 'buy' ? [500, 1000, 5000].map((v) => `<button type="button" class="btn ghost small" data-dqe="${v}">${int(v)} €</button>`).join('') : `<button type="button" class="btn ghost small" data-dqe="all">Alle</button>`}</div></div></div>
    <div class="klartext"><span class="klar-h">Klartext</span><dl class="klar-rows">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="klar-say">${scenario(x, x)}</p></div>
    <p class="d-risk small"><b>Risiko:</b> ${esc(RISK_TEXT)}</p>
    <button type="submit" class="btn ${side === 'buy' ? 'buy' : 'sell'} wide" id="dSubmit" ${warn || lostAcc || x.status !== 'active' || x.closed ? 'disabled' : ''}>${side === 'buy' ? 'Kaufen' : 'Verkaufen'} – ${esc(x.name)}${tk.account !== 'main' || multiAcc() ? ` für ${esc(accShort(tk.account))}` : ''}</button>
    <div class="hint after-submit" aria-live="polite">${esc(warn || (x.closed ?? ''))}</div>`;
}

function paintTicket() {
  if (!tk) return;
  const body = tk.el.querySelector('#dBody');
  patch(body, ticketBody());
}

async function refreshTicket() {
  if (!tk || tk.busy) return;
  try {
    const r = await request('derivQuote', { id: tk.prod.id });
    if (!tk || r.deriv.id !== tk.prod.id) return;
    tk.prod = r.deriv;
    paintTicket();
  } catch { /* nächster Versuch */ }
}

export async function openDerivTicket(id, { side = 'buy', qty = 0, account = null } = {}) {
  if (!loggedIn()) { toast('Zum Handeln bitte anmelden.', 'info'); return; }
  let prod;
  try { prod = (await request('derivQuote', { id })).deriv; } catch (e) { toast(e.message, 'err'); return; }
  tk?.close();
  const acct = account ?? (S.account === 'battle' && S.battlePortfolio ? 'battle' : 'main');
  if (S.account === 'fund') toast('Im Clan-Fonds sind Hebelprodukte nicht erlaubt – der Kauf läuft über dein Hauptdepot.', 'info');
  if (side === 'sell' && !prod.held) side = 'buy';
  const defQty = qty || (side === 'sell' ? prod.held : Math.max(1, Math.floor(1000 / Math.max(0.001, prod.ask))));
  const { el, close } = openModal(`<h2>${esc(prod.name)}</h2>
    <p class="muted small d-sub">${esc(KIND_LONG[prod.kind])} · Emittent Wiborische Handelsbank · ${esc(prod.id)}</p>
    <form id="derivTicket" class="d-ticket" novalidate aria-label="Orderticket Hebelprodukt"><div id="dBody"></div></form>`,
  { label: `Orderticket ${prod.name}`, cls: 'd-modal', onClose: () => { clearInterval(tk?.timer); tk = null; } });
  tk = { el, close, prod, side, qty: defQty, account: acct, accId: acct === 'battle' ? S.battlePortfolio?.accountId ?? null : null, timer: setInterval(refreshTicket, 2000), busy: false };
  paintTicket();
  el.addEventListener('click', (e) => {
    const s = e.target.closest('[data-dside]');
    if (s && !s.disabled) { tk.side = s.dataset.dside; tk.qty = tk.side === 'sell' ? (tk.prod.held ?? 0) : Math.max(1, Math.floor(1000 / Math.max(0.001, tk.prod.ask))); paintTicket(); return; }
    const a = e.target.closest('[data-dacc]');
    if (a) { tk.account = a.dataset.dacc; tk.accId = tk.account === 'battle' ? S.battlePortfolio?.accountId ?? null : null; paintTicket(); return; }
    const q = e.target.closest('[data-dqe]');
    if (q) { tk.qty = q.dataset.dqe === 'all' ? (tk.prod.held ?? 0) : Math.max(1, Math.floor(Number(q.dataset.dqe) / Math.max(0.001, tk.prod.ask))); paintTicket(); }
  });
  el.addEventListener('input', (e) => { if (e.target.id === 'dQty') { tk.qty = Math.max(0, Math.floor(Number(e.target.value) || 0)); paintTicket(); } });
  el.querySelector('#derivTicket').addEventListener('submit', (e) => { e.preventDefault(); submit(); });
}

async function submit() {
  if (!tk || tk.busy) return;
  const x = tk.prod;
  if (!(tk.qty >= 1)) { toast('Bitte eine Stückzahl ≥ 1 eingeben', 'err'); return; }
  let withAck = false;
  if (tk.side === 'buy' && !ack && !S.profile?.derivAck) {
    const ok = await ask({ title: 'Wichtiger Hinweis: Hebelprodukte', ok: 'Verstanden – weiter',
      html: `<p class="d-ack"><b>${esc(RISK_TEXT)}</b></p><ul class="small"><li>Optionsscheine verlieren jeden Tag an Zeitwert und können wertlos verfallen.</li><li>Turbos verfallen sofort wertlos, sobald der Basiswert die Knock-out-Schwelle berührt – auch außerhalb deines Blicks.</li><li>Du kannst höchstens deinen Einsatz verlieren; ein Hebel von 10 macht aus 1 % Kursbewegung etwa 10 % Gewinn oder Verlust.</li></ul>` });
    if (!ok) return;
    withAck = true;
  }
  tk.busy = true;
  // Wiederholung ohne sichere Antwort (Zeitüberschreitung, Verbindungsabbruch): dieselbe clientId → der Server kauft nicht doppelt
  const key = `${x.id}|${tk.side}|${tk.qty}|${tk.account}`;
  if (!(unsure && unsure.key === key && Date.now() - unsure.ts < 9 * 60_000)) unsure = { key, cid: `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, ts: Date.now() };
  const cid = unsure.cid;
  const body = { id: x.id, side: tk.side, qty: tk.qty, account: tk.account, accountId: tk.accId || undefined, clientId: cid, ack: withAck || undefined };   // accountId: Konto, das das Ticket zeigt
  const send = () => request('derivOrder', body);
  try {
    let r;
    try { r = await send(); } catch (e) {
      if (!e.needAck) throw e;
      if (!(await ask({ title: 'Wichtiger Hinweis: Hebelprodukte', html: `<p class="d-ack"><b>${esc(RISK_TEXT)}</b></p>`, ok: 'Verstanden – kaufen' }))) return;
      body.ack = true; r = await send();
    }
    unsure = null;
    ack = ack || tk.side === 'buy';
    const o = r.order;
    toast(`${o.side === 'buy' ? 'Kauf' : 'Verkauf'} ${int(o.qty)} × ${o.name} zu ${n3(o.price)} € · Gebühr ${eur(o.fee)}${o.realized ? ` · realisiert ${o.realized > 0 ? '+' : ''}${eur(o.realized)}` : ''}${o.duplicate ? ' (bereits ausgeführt)' : ''}${tk.account !== 'main' || multiAcc() ? ` · ${accLong(tk.account)}` : ''}`, 'ok', { title: 'Hebelprodukt ausgeführt' });
    tk?.close();
    load(true);
  } catch (e) {
    if (!/Zeitüberschreitung|Verbindung/.test(e.message)) unsure = null;
    toast(e.message, 'err', { title: 'Nicht ausgeführt' }); refreshTicket();
  }
  finally { if (tk) tk.busy = false; }
}

// ---------------------------------------------------------------- Depot
export function derivDepotHtml(p) {
  const list = p?.derivs ?? [];
  if (!list.length) return '';
  const total = list.reduce((a, x) => a + x.value, 0), pnl = list.reduce((a, x) => a + x.pnl, 0);
  const riskOf = (x) => (isW(x.kind) ? `${fmtExp(x)}<small class="block ${x.daysLeft < 2 ? 'down' : 'muted'}">${num(x.daysLeft, 1)} Handelstage</small>` : `KO ${num(x.ko)}<small class="block ${x.dist < 0.03 ? 'down' : 'muted'}">${num((x.dist ?? 0) * 100, 1)} % Abstand</small>`);
  const sell = (x) => `<button type="button" class="btn ghost small" data-act="derivSell" data-id="${esc(x.id)}" data-qty="${x.qty}" ${x.bid > 0 ? '' : 'disabled title="Kein Geldkurs – wertlos"'}>Verkaufen</button>`;
  const rows = list.map((x) => `<tr><td><button type="button" class="linkish" data-act="derivOpen" data-id="${esc(x.id)}"><b>${esc(x.name)}</b></button><small class="muted block">${esc(x.id)}</small></td>
      <td class="num">${int(x.qty)}</td><td class="num">${n3(x.avgCost)}</td><td class="num">${n3(x.bid)}</td><td class="num">${eur(x.value)}</td>
      <td class="num">${chgEur(x.pnl)}<small class="block">${chg(x.pnlPct)}</small></td><td class="num">${x.lev ? num(x.lev, 1) : '–'}</td><td>${riskOf(x)}</td>
      <td><div class="row-actions">${sell(x)}</div></td></tr>`).join('');
  // Handy: Karten statt breiter Tabelle (gleiche Umschaltung wie die Positionen im Depot, .dp-cards / .dp-ptable)
  const cards = list.map((x) => {
    const near = isW(x.kind) ? x.daysLeft < 2 : x.dist < 0.03;
    const risk = isW(x.kind) ? `fällig ${fmtExp(x)} (${num(x.daysLeft, 1)} Handelstage)` : `KO ${num(x.ko)} (${num((x.dist ?? 0) * 100, 1)} % Abstand)`;
    return `<li class="dp-pc">
      <div class="dp-pc-top"><button type="button" class="linkish dp-dname" data-act="derivOpen" data-id="${esc(x.id)}"><b>${esc(x.name)}</b></button>
        <span class="dp-pc-val"><b class="num">${eur(x.value)}</b><span class="num dp-pc-pnl">${chgEur(x.pnl)} <small>${chg(x.pnlPct)}</small></span></span></div>
      <div class="dp-pc-mid"><span class="muted small num">${int(x.qty)} St. · Ø ${n3(x.avgCost)} → ${n3(x.bid)}${x.lev ? ` · Hebel ${num(x.lev, 1)}` : ''}</span></div>
      <div class="dp-pc-bot"><span class="small ${near ? 'down' : 'muted'}">${risk}</span><span class="row-actions">${sell(x)}</span></div></li>`;
  }).join('');
  return `<div class="card d-depot" id="dpDerivs"><h2 class="card-h"><span class="ch-t">Hebelprodukte <span class="dp-gn">${int(list.length)}</span></span> <span class="muted small num">${eur(total, 0)} · G/V ${chgEur(pnl)}</span></h2><div class="body flush scroll-x">
    <ul class="dp-cards" aria-label="Hebelprodukte">${cards}</ul>
    <table class="dp-ptable"><thead><tr><th>Produkt</th><th class="num">Stück</th><th class="num">Ø Einstand</th><th class="num">Geld</th><th class="num">Wert</th><th class="num">G/V</th><th class="num">Hebel</th><th>Fälligkeit / Knock-out</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small pad">Bewertet zum Geldkurs des Emittenten, ohne Margin – du kannst höchstens den Einsatz verlieren. Optionsscheine werden bei Fälligkeit bar abgerechnet, Turbos verfallen bei Knock-out sofort.</p></div></div>`;
}

// ---------------------------------------------------------------- Ereignisse
export function initDerivs() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'derivOpen') openDerivTicket(a.dataset.id);
    else if (act === 'derivSell') openDerivTicket(a.dataset.id, { side: 'sell', qty: Number(a.dataset.qty) });
    else if (act === 'dKind') { F.kind = a.dataset.kind; store.set('dKind', F.kind); if (tabOn()) renderDerivTab(tabEl, { fetch: false }); }
    else if (act === 'dUse') { useIndex = a.dataset.u === 'idx'; data = null; if (tabOn()) renderDerivTab(tabEl); }
    else if (act === 'dAll') { showAll = showAll === allKey() ? '' : allKey(); if (tabOn()) renderDerivTab(tabEl, { fetch: false }); }
    else if (act === 'dReveal') { reveal = true; store.set('dReveal', true); if (tabOn()) renderDerivTab(tabEl); }
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dsort]');
    if (!b) return;
    const k = b.dataset.dsort;
    if (F.sort === k) F.dir = -F.dir; else { F.sort = k; F.dir = 1; }
    store.set('dSort', F.sort);
    if (tabOn()) renderDerivTab(tabEl, { fetch: false });
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'dTenor') { F.tenor = e.target.value; if (tabOn()) renderDerivTab(tabEl, { fetch: false }); }
    else if (e.target.id === 'dLev') { F.lev = e.target.value; if (tabOn()) renderDerivTab(tabEl, { fetch: false }); }
    else if (e.target.id === 'dSortSel') { F.sort = e.target.value; F.dir = 1; store.set('dSort', F.sort); if (tabOn()) renderDerivTab(tabEl, { fetch: false }); }
  });
  // Kurse im offenen Reiter laufend auffrischen
  setInterval(() => {
    if (!tabOn() || tabEl.offsetParent === null || document.hidden) return;
    if (S.simple && !reveal) return;
    load();
  }, 3000);
  on('derivKO', (m) => {
    toast(`${uName(m.u)} hat die Schwelle ${num(m.strike)} berührt (${num(m.spot)}${m.venue === 'evening' ? ', Mitte des Market Makers im Abendhandel' : ''}). ${int(m.qty)} Stück ${m.name} sind wertlos verfallen: −${eur(m.loss)}${m.account === 'battle' ? ' (Battle-Depot)' : ''}.`, 'err', { title: 'Knock-out', ms: 12_000 });
    browserNotify('Knock-out', `${m.name}: −${eur(m.loss)}`);
    if (tk?.prod?.id === m.id) refreshTicket();
    load(true);
  });
  on('derivExpiry', (m) => toast(`${m.name}: ${int(m.qty)} Stück abgerechnet zu ${n3(m.price)} € (${m.realized >= 0 ? '+' : ''}${eur(m.realized)}).`, m.price > 0 ? 'ok' : 'warn', { title: 'Optionsschein fällig' }));
}
