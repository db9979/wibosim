// Auswertung der eigenen Trades (Server: tradejournal.js) als eigener Bereich im Depot: Trefferquote, Haltedauer,
// Ergebnis je Branche und Produktart, beste und schlechteste Entscheidung, Gebührenanteil und Verhaltensmuster.
// „Coach erklärt das“ öffnet den Börsencoach mit der Auswertung (Vorlage sofort, Sprachmodell formuliert ggf. nach).
import { incomeRows } from './uicore.js';
import { S, changed, loggedIn, sub } from './state.js';
import { request } from './net.js';
import { esc, int, num, eur, chgEur, frac } from './util.js';
import { icon } from './icons.js';
import { logo } from './logos.js';
import { sectorIcon, sectorHue } from './sectoricons.js';
import { openCoachChat } from './coach.js';
import { rateHtml } from './textrate.js';   // Daumen an der Erklärung (nur Offline-Text)

const STALE_MS = 60_000;
const LEVEL = { warn: ['warn', 'Achtung'], hint: ['bulb', 'Hinweis'], good: ['check', 'Gut'] };
const KIND_ICON = { stock: 'bars', etf: 'pie', bond: 'bank', commodity: 'flame', fx: 'exchange', crypto: 'chip', deriv: 'bolt' };
let loading = false, loadedAt = 0, loadedTrades = -1;

/** Auswertung laden (höchstens jede Minute automatisch oder wenn neue Trades dazugekommen sind) */
export function loadTradeJournal(force = false) {
  if (!loggedIn() || loading) return;
  const trades = S.portfolio?.trades ?? 0;
  if (!force && S.tradeJournal && Date.now() - loadedAt < STALE_MS && trades === loadedTrades) return;
  loading = true;
  request('tradeJournal', {}, { feedback: false })
    .then((r) => { S.tradeJournal = r.tradeJournal; loadedTrades = trades; changed('tradeJournal'); })
    .catch(() => { loadedTrades = trades; /* Bereich bleibt beim letzten Stand */ })
    .finally(() => { loading = false; loadedAt = Date.now(); });
}

const tile = (ic, tone, label, value, sub = '') => `<div class="dp-tile t-${tone}"><span class="dp-ti">${icon(ic, { size: 18 })}</span><div><small>${label}</small><b>${value}</b>${sub ? `<small class="dp-ts">${sub}</small>` : ''}</div></div>`;
const sgnPct = (x) => (x === null || x === undefined ? '' : `${x >= 0 ? '+' : '−'}${num(Math.abs(x), 1)} %`);

/** Balken je Zeile, Nulllinie in der Mitte: links Verlust, rechts Gewinn */
function barsHtml(rows, { title, sector = false }) {
  if (!rows?.length) return '';
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.pnl)));
  return `<figure class="tj-bars"><figcaption>${esc(title)}</figcaption><ul>${rows.slice(0, 8).map((r) => {
    const w = Math.max(2, Math.round((Math.abs(r.pnl) / max) * 100));
    const ic = sector ? sectorIcon(r.key, { size: 16 }) : icon(KIND_ICON[r.key] ?? 'bars', { size: 16 });
    const hue = sector ? ` style="--tj-hue:${sectorHue(r.key)}"` : '';
    return `<li class="tj-row"${hue}><span class="tj-lbl">${ic}<span>${esc(r.label)}</span></span>
      <span class="tj-track" aria-hidden="true"><span class="tj-neg">${r.pnl < 0 ? `<i style="width:${w}%"></i>` : ''}</span><span class="tj-pos">${r.pnl > 0 ? `<i style="width:${w}%"></i>` : ''}</span></span>
      <span class="tj-val">${chgEur(r.pnl)}<small class="muted">${int(r.n)} Trade${r.n === 1 ? '' : 's'} · ${frac(r.hitRate, 0)} im Plus</small></span></li>`;
  }).join('')}</ul></figure>`;
}

function decisionHtml(d, good) {
  if (!d) return `<div class="tj-dec ${good ? 'is-best' : 'is-worst'} is-empty"><small>${good ? 'Beste Entscheidung' : 'Schlechteste Entscheidung'}</small><p class="muted small">${good ? 'Noch kein Trade mit Gewinn.' : 'Noch kein Trade mit Verlust.'}</p></div>`;
  const mark = d.product === 'deriv' ? `<span class="tj-dico">${icon('bolt', { size: 20 })}</span>` : logo(d.symbol, { size: 36 });
  return `<div class="tj-dec ${good ? 'is-best' : 'is-worst'}">
    <small>${good ? 'Beste Entscheidung' : 'Schlechteste Entscheidung'}</small>
    <div class="tj-dec-b">${mark}<div><b>${esc(d.name)}</b><span class="muted small">${d.side === 'short' ? 'Leerverkauf · ' : ''}${int(d.qty)} Stück${d.hold ? ` · gehalten ${esc(d.hold)}` : ''}${d.forced ? ' · zwangsweise geschlossen' : ''}</span></div>
    <span class="tj-dec-v">${chgEur(d.pnl)}<small class="${d.pnl >= 0 ? 'up' : 'down'}">${sgnPct(d.pct)}</small></span></div></div>`;
}

export function incomeHtml(p) {
  const v = p.kind === 'main' ? S.tradeJournal : null;
  const rows = incomeRows(v);
  if (!rows.length) return '';
  return `<details class="dp-brk" data-k="dp-brk"><summary>Erträge gesamt aufschlüsseln</summary><ul>${rows.map(([k, x, t]) => `<li><span>${k}${t ? ` <small class="muted">${t}</small>` : ''}</span><b class="num">${chgEur(x)}</b></li>`).join('')}
    <li class="dp-brk-sum"><span>Erträge gesamt <small class="muted">vor Steuern, diese Saison</small></span><b class="num">${chgEur(v.total)}</b></li></ul></details>`;
}

const paras = (t) => String(t ?? '').split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join('');

/** Bereich „Auswertung deiner Trades“ (nur Hauptdepot) */
export function tradeJournalCardHtml() {
  if (!loggedIn()) return '';
  const v = S.tradeJournal;
  const trades = S.portfolio?.trades ?? 0;
  if (!v || Date.now() - loadedAt > STALE_MS || trades !== loadedTrades) queueMicrotask(() => loadTradeJournal());
  if (v && !v.enabled) return '';
  const head = `<h2 class="card-h">Auswertung deiner Trades${v ? ` <span class="muted small">Saison ${int(v.season)}</span>` : ''}</h2>`;
  if (!v) return `<div class="card tj-card">${head}<div class="body"><p class="muted">Deine Trades werden ausgewertet …</p></div></div>`;
  if (!v.closed) {
    return `<div class="card tj-card">${head}<div class="body"><p class="muted small dp-none">Noch nichts auszuwerten: Sobald du eine Position wieder verkaufst oder einen Leerverkauf eindeckst, siehst du hier Trefferquote, Haltedauer, beste und schlechteste Entscheidung und typische Muster.</p></div></div>`;
  }
  const fee = v.feeShareGross !== null && v.feeShareGross !== undefined ? `${frac(v.feeShareGross, 0)} vom Gewinn vor Gebühren` : `${num(v.feePctTurnover, 2)} % vom Umsatz`;
  const pats = (v.patterns ?? []).map((t) => {
    const [ic, lbl] = LEVEL[t.level] ?? LEVEL.hint;
    return `<li class="coach-tip lv-${esc(t.level)}"><span class="coach-lv" title="${lbl}">${icon(ic, { size: 16, label: lbl })}</span><div class="coach-tip-b"><b>${esc(t.title)}</b><span>${esc(t.text)}</span></div></li>`;
  }).join('');
  const explain = v.coach
    ? `<button type="button" class="btn small" data-act="tjExplain">${icon('chat')} Coach erklärt das</button>`
    : `<details class="tj-explain" data-k="tj-explain"><summary>Ausführliche Erklärung</summary><div class="tj-explain-b">${paras(v.explain)}${rateHtml(v, 'explain') ? `<p class="small">${rateHtml(v, 'explain')}</p>` : ''}</div></details>`;
  return `<div class="card tj-card">${head}<div class="body">
    <div class="dp-tiles tj-tiles">
      ${tile('target', v.hitRate >= 0.5 ? 'up' : 'down', 'Trefferquote', frac(v.hitRate, 0), `${int(v.wins)} von ${int(v.closed)} im Plus`)}
      ${tile('hourglass', 'info', 'Ø Haltedauer', esc(v.hold ?? '–'), v.holdWin || v.holdLoss ? `Gewinner ${esc(v.holdWin ?? '–')} · Verlierer ${esc(v.holdLoss ?? '–')}` : '')}
      ${tile('check', v.net < 0 ? 'down' : 'up', 'Handelsergebnis', chgEur(v.net), `nach Gebühren, vor Steuern${v.profitFactor === null || v.profitFactor === undefined ? '' : ` · Profit-Faktor ${num(v.profitFactor, 2)}`}`)}
      ${tile('ticket', 'muted', 'Gebühren', eur(v.fees), esc(fee))}
    </div>
    <details class="tm-fold" data-k="tj-more"><summary>Branchen, Entscheidungen und Muster <small class="muted">${int((v.patterns ?? []).length)} Muster</small></summary><div class="tm-fold-b">
    <div class="tj-grid">
      ${barsHtml(v.bySector, { title: 'Ergebnis je Branche (Aktien)', sector: true })}
      ${barsHtml(v.byKind, { title: 'Ergebnis je Produktart' })}
    </div>
    <p class="muted small tj-note">Je Verkauf zählt das Ergebnis nach der Verkaufsgebühr; Teilausführungen einer Order sind ein Trade. Die Kaufgebühren (zusammen ${eur(Math.max(0, (v.realized ?? 0) - (v.net ?? 0)))}) stecken nur im „Handelsergebnis“.</p>
    <div class="tj-decs">${decisionHtml(v.best, true)}${decisionHtml(v.worst, false)}</div>
    <h3 class="h4 tj-ph">Verhaltensmuster</h3>
    <ul class="coach-tips tj-pats" aria-label="Verhaltensmuster">${pats}</ul>
    </div></details>
    <div class="coach-acts tj-acts">${explain}<small class="muted coach-disc">Nur für das Spiel – keine Anlageberatung.</small></div>
  </div></div>`;
}

export function initTradeJournal() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="tjExplain"]');
    if (a) openCoachChat('coach', { tip: 'journal', q: 'Auswertung deiner Trades' });
  });
  sub('profile', () => { if (!loggedIn()) { S.tradeJournal = null; loadedTrades = -1; } });
}
