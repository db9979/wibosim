// Admin: Marktanalyse im KI-Leitstand – warum bewegt sich der Markt heute? Ampel nach Erklärbarkeit, Zerlegung der
// Indexbewegung, Ursachen je Wert, Handelsanteile und Konzentration je Konto (mit Namen, nur hier), Empfehlungen mit
// Aktionen (Durchsage „Marktlage“ vorbereiten, Prüffall anlegen, Einstellung öffnen), Zeitleiste und Prüffälle.
// Daten: GET /api/admin/marketwhy (src/marketwhy.js). Eingebunden über adminops.js (Platz #mwAdmin, Laden mit loadOps).
import { api } from './net.js';
import { toast } from './ui.js';
import { esc, $ } from './util.js';
import { icon } from './icons.js';
import { A, render } from './adminbase.js';
import { loadOps } from './adminops.js';
import { ampelHtml, headHtml, driversHtml, contribHtml, whoHtml, timelineHtml, markerDetail, causesLine, pctS, ppS, WHO } from './mktwhyviz.js';

let mw = null, sel = -1, loading = false, bound = false;
const de = (x, d = 0) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = (x) => `${de(x)} €`;
const hm = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const REC_TONE = { ok: 'ok', durchsage: 'info', balancing: 'warn', aufsicht: 'alert' };
const PHASE = { preopen: 'vor der Eröffnung', opening: 'Eröffnungsauktion', continuous: 'laufender Handel', closing: 'Schlussauktion', closed: 'Handelsschluss' };

/** Platz in der Karte des KI-Leitstands (adminops.js opsHtml) */
export function marktSlotHtml() {
  return `<section class="card mw-admin" id="mwAdmin" aria-label="Marktanalyse">${mw ? cardInner() : `<h2 class="card-h"><span class="ops-h-t">${icon('market')} Marktanalyse</span></h2><div class="body"><p class="muted">Lade …</p></div>`}</section>`;
}

export async function loadMarkt() {
  bind();
  if (loading) return;
  loading = true;
  try { mw = await api('/api/admin/marketwhy'); } catch (e) { toast(e.message, 'err'); } finally { loading = false; }
  draw();
}

function draw() {
  const el = $('#mwAdmin');
  if (!el || !mw) return;
  const open = [...el.querySelectorAll('details')].map((d) => d.open);
  el.innerHTML = cardInner();
  if (open.length) el.querySelectorAll('details').forEach((d, k) => { if (k < open.length) d.open = open[k]; });
}

function textHtml() {
  const t = mw.text;
  if (!t?.text) return '';
  const by = t.pending ? '<span class="ops-by ops-pending" role="status"><span class="ops-dots" aria-hidden="true"><i></i><i></i><i></i></span>Sprachmodell formuliert …</span>'
    : t.by === 'ki' ? '<span class="ki-badge" title="Vom Sprachmodell formuliert – nur aus den Fakten der Analyse">KI</span>' : '<span class="ops-by" title="Offline-Text aus den Fakten der Analyse (ohne Sprachmodell)">Vorlage</span>';
  return `<div><p class="mw-text${t.pending ? ' is-pending' : ''}">${esc(t.text)}</p><p class="small muted">Einschätzung ${by} · Vermutungen nur aus den erfassten Fakten, keine neuen Zahlen.</p></div>`;
}

function recHtml(r) {
  const acts = [];
  if (r.kind === 'durchsage') acts.push(`<button type="button" class="btn small" data-mw="draft" data-note="${esc(r.note)}">${icon('megaphone')}<span>Entwurf erstellen</span></button>`);
  if (r.kind === 'aufsicht') {
    acts.push(`<button type="button" class="btn small" data-mw="case" data-sym="${esc(r.symbol)}" data-acc="${esc(r.account ?? '')}" data-reason="${esc(r.reason)}">${icon('shield')}<span>Prüffall anlegen</span></button>`);
    if (r.accountName) acts.push(`<button type="button" class="btn small ghost" data-mw="akte" data-name="${esc(r.accountName)}">Akte ${esc(r.accountName)}</button>`);
  }
  if (r.kind === 'balancing' && r.param?.key) acts.push(`<button type="button" class="btn small ghost" data-mw="set" data-cat="${esc(r.param.cat)}" data-q="${esc(r.param.label)}">${icon('wrench')}<span>Einstellung „${esc(r.param.label)}“</span></button>`);
  if (r.kind === 'balancing' && !r.param?.key) acts.push(`<button type="button" class="btn small ghost" data-mw="set" data-cat="${esc(r.param?.cat ?? 'market')}" data-q="">${icon('wrench')}<span>Einstellungen ${esc(r.param?.label ?? '')}</span></button>`);
  return `<li class="mw-rec t-${REC_TONE[r.kind] ?? 'info'}"><div><b>${esc(r.title)}</b><p class="small">${esc(r.text)}</p></div>${acts.length ? `<div class="mw-acts">${acts.join('')}</div>` : ''}</li>`;
}

function whoMini(sym) {
  const w = mw.who?.bySym?.[sym];
  if (!w?.eur) return '<span class="muted small">kein Umsatz</span>';
  return `<span class="mw-who-bar" style="width:90px;display:inline-flex;height:8px" title="${esc(Object.entries(w.by).filter(([, v]) => v > 0.004).map(([k, v]) => `${WHO[k]} ${de(v * 100)} %`).join(' · '))}">${Object.entries(w.by).filter(([, v]) => v > 0.004).map(([k, v]) => `<i class="w-${k}" style="width:${(v * 100).toFixed(1)}%"></i>`).join('')}</span> <small class="muted num">${eur(w.eur)}</small>`;
}

function stocksTable() {
  const ss = mw.stocks ?? [];
  if (!ss.length) return '<p class="muted small">Keine auffälligen Werte.</p>';
  return `<table class="mw-stk"><tbody>${ss.map((s) => `<tr><td><span class="mw-sdot s-${esc(s.ampel)}" title="Ampel ${esc(s.ampel)}"></span><b>${esc(s.name)}</b> <small class="muted">${esc(s.symbol)}</small><br><small class="muted">${causesLine(s)}</small></td>
    <td class="num"><span class="${s.change > 0 ? 'up' : s.change < 0 ? 'down' : ''}">${pctS(s.change, 2)}</span>${s.contrib != null ? `<br><small class="muted">${ppS(s.contrib)} im Index</small>` : '<br><small class="muted">nicht im Index</small>'}</td>
    <td class="num"><small>${de(s.explained * 100)} % erklärt</small><br>${whoMini(s.symbol)}</td></tr>`).join('')}</tbody></table>`;
}

function concTable() {
  const cs = mw.conc ?? [];
  if (!cs.length) return '<p class="muted small">Heute keine Konten mit nennenswertem Anteil (Spieler und KI-Rivalen).</p>';
  // schmale Bildschirme: die Tabelle scrollt in sich (mit Prüffall-Knopf ist sie breiter als ein Handy)
  return `<div class="scroll-x"><table class="mw-conc"><thead><tr><th>Wert</th><th>Konto</th><th class="num">Kauf</th><th class="num">Verkauf</th><th class="num">Umsatz</th><th></th></tr></thead><tbody>${cs.map((c) => `<tr class="${c.flagged ? 'is-flag' : ''}">
    <td>${esc(c.stockName)}</td><td><button type="button" class="linkish" data-mw="akte" data-name="${esc(c.name)}" title="In der Spielerliste öffnen">${esc(c.name)}</button> <small class="mw-tag">${c.kind === 'rivale' ? 'KI-Rivale' : 'Spieler'}</small></td>
    <td class="num">${de(c.buy * 100)} %</td><td class="num">${de(c.sell * 100)} %</td><td class="num">${eur(c.eur)}</td>
    <td>${c.flagged ? `<span class="mw-flag">über ${de(mw.cfg.concPct)} %</span> <button type="button" class="btn small ghost" data-mw="case" data-sym="${esc(c.symbol)}" data-acc="${esc(c.id)}" data-reason="konzentration">Prüffall</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

function casesHtml() {
  const cs = mw.cases ?? [];
  if (!cs.length) return '<p class="muted small">Noch keine Prüffälle. Prüffälle sind intern: kein Bußgeld, keine Nachricht an das Konto.</p>';
  return `<ul class="mw-cases">${cs.map((c) => `<li><span class="mw-tag">${c.status === 'offen' ? 'offen' : 'erledigt'}</span><b>${esc(c.stockName)}</b>${c.accountName ? ` · ${esc(c.accountName)}` : ''} · <span class="muted small">${c.reason === 'ohneEreignis' ? 'Bewegung ohne Ereignis' : 'Konzentration'}${c.share != null ? ` ${de(c.share * 100)} %` : ''} · Tag ${esc(c.day)} · ${esc(c.by)}</span>
    ${c.status === 'offen' ? `<button type="button" class="btn small ghost" data-mw="done" data-id="${esc(c.id)}">erledigt</button>` : ''}</li>`).join('')}</ul>`;
}

function cardInner() {
  const a = mw;
  return `<h2 class="card-h"><span class="ops-h-t">${icon('market')} Marktanalyse ${ampelHtml(a.ampel.level, { label: false })}</span>
      <span class="muted small">${esc(PHASE[a.phase] ?? a.phase)} · Stand ${esc(hm(a.at))}</span><button type="button" class="btn ghost small" data-mw="reload" aria-label="Marktanalyse aktualisieren">${icon('refresh')}<span>Aktualisieren</span></button></h2>
    <div class="body">
      ${headHtml(a)}
      ${textHtml()}
      <div><h3 class="mw-sh">Empfehlungen</h3><ul class="mw-recs">${(a.recs ?? []).map(recHtml).join('')}</ul></div>
      <div class="mw-cols">
        <div><h3 class="mw-sh">Ursachen der Indexbewegung</h3>${driversHtml(a)}</div>
        <div><h3 class="mw-sh">Beiträge der Indexwerte</h3>${contribHtml(a, { n: 8, sym: false })}</div>
      </div>
      <details class="mw-fold" open><summary>Zeitleiste des Tages</summary><div data-mw-atl>${timelineHtml(a.timeline, { sel })}</div><div data-mw-amkd>${sel >= 0 ? markerDetail(a, sel, { admin: true }) : ''}</div></details>
      <details class="mw-fold" open><summary>Relevante Werte und ihre Ursachen</summary>${stocksTable()}</details>
      <details class="mw-fold" open><summary>Wer hat gehandelt?</summary>${whoHtml(a.who?.all, { title: 'Umsatzanteile je Teilnehmerart' })}<p class="small muted">Tagesumsatz ${eur(a.who?.eur ?? 0)} (ohne Abendhandel und Anleihen).</p>
        <h3 class="mw-sh">Konzentration je Konto</h3>${concTable()}</details>
      <details class="mw-fold"><summary>Prüffälle (${(a.cases ?? []).filter((c) => c.status === 'offen').length} offen)</summary>${casesHtml()}</details>
      <p class="small muted">Schwellen: Ampel ab ${de(a.cfg.indexPct)} % Indexbewegung, gelb unter ${de(a.cfg.explainedPct)} % erklärt, rot bei einer Aktie über ${de(a.cfg.redPct)} % ohne Ereignis, Konzentration ab ${de(a.cfg.concPct)} %.
        <button type="button" class="link-btn" data-mw="set" data-cat="market" data-q="Marktanalyse">Schwellen einstellen</button></p>
    </div>`;
}

// ---------------------------------------------------------------- Aktionen
async function onClick(e) {
  const mk = e.target.closest('#mwAdmin [data-mw-mk]');
  if (mk && mw) {
    const k = Number(mk.dataset.mwMk);
    sel = sel === k ? -1 : k;
    const t = $('#mwAdmin [data-mw-atl]'), d = $('#mwAdmin [data-mw-amkd]');
    if (t) t.innerHTML = timelineHtml(mw.timeline, { sel });
    if (d) d.innerHTML = sel >= 0 ? markerDetail(mw, sel, { admin: true }) : '';
    return;
  }
  const accBtn = e.target.closest('#mwAdmin [data-mw-acc]');
  if (accBtn) { const p = (mw?.conc ?? []).find((c) => c.id === accBtn.dataset.mwAcc); goPlayers(p?.name ?? ''); return; }
  const b = e.target.closest('[data-mw]');
  if (!b) return;
  const act = b.dataset.mw;
  if (act === 'reload') { loadMarkt(); return; }
  if (act === 'draft') {
    try {
      await api('/api/admin/ops/draft', { method: 'POST', body: { kind: 'markt', note: b.dataset.note ?? '' } });
      toast('Entwurf „Marktlage“ erstellt – unter „Ankündigung entwerfen“ prüfen und senden.', 'ok');
      await loadOps();
      document.getElementById('opsDrafts')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) { toast(err.message, 'err'); }
    return;
  }
  if (act === 'case') {
    try {
      const r = await api('/api/admin/marketwhy/case', { method: 'POST', body: { symbol: b.dataset.sym, account: b.dataset.acc || null, reason: b.dataset.reason } });
      mw = r.view ?? mw; draw();
      toast('Prüffall angelegt (intern, ohne Bußgeld).', 'ok');
    } catch (err) { toast(err.message, 'err'); }
    return;
  }
  if (act === 'done') {
    try { const r = await api(`/api/admin/marketwhy/case/${encodeURIComponent(b.dataset.id)}/done`, { method: 'POST', body: {} }); mw = r.view ?? mw; draw(); } catch (err) { toast(err.message, 'err'); }
    return;
  }
  if (act === 'set') {
    A.sec = 'settings'; A.set = null; A.setCat = b.dataset.cat || 'market'; A.setQuery = b.dataset.q ?? '';
    await render(); window.scrollTo(0, 0);
    return;
  }
  if (act === 'akte') goPlayers(b.dataset.name ?? '');
}

async function goPlayers(name) {
  A.sec = 'players'; A.filter = name;
  await render(); window.scrollTo(0, 0);
}

function bind() {
  if (bound) return;
  bound = true;
  document.addEventListener('click', onClick);
}
