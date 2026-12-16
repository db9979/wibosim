// Admin: KI-Leitstand – Status des Sprachmodells (Sicherung, Warteschlange, Zwecke), Verbindungstest,
// Tageszusammenfassung und Entwürfe für Ankündigungen (opsdesk.js auf dem Server).
// Alles funktioniert auch ohne Modell: Zusammenfassung und Entwürfe kommen dann aus Vorlagen.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, when, ago, countdown, patch } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { A } from './adminbase.js';
import { refreshHead } from './adminhead.js';
import { marktSlotHtml, loadMarkt } from './adminmarkt.js';   // Karte „Marktanalyse“

let ops = null;          // Antwort von GET /api/admin/ops
let testRes = null;      // letzter Verbindungstest
let testing = false;
const probes = new Map();   // Zweck → letztes Ergebnis des Probelaufs (neueste zuerst angezeigt)
let probing = null;         // Zweck, der gerade geprüft wird
let probeQueue = [];        // „Alle nacheinander“
let styleDirty = false;     // Formular „Ton und Länge“ bearbeitet, noch nicht gespeichert
let kind = 'wartung';
let pollT = 0, pollN = 0, tickT = 0;
let active = () => false;
let allP = false;           // alle Zwecke zeigen (sonst die auffälligen und meistgenutzten)

const TONE = { alert: 'Alarm', warn: 'Achtung', info: 'Info', ok: 'in Ordnung' };
const KIND_ICON = { wartung: 'wrench', saison: 'season', markt: 'market', neuerung: 'sparkles', frei: 'megaphone' };
const byBadge = (by, pending) => (pending
  ? '<span class="ops-by ops-pending" role="status"><span class="ops-dots" aria-hidden="true"><i></i><i></i><i></i></span>Sprachmodell formuliert …</span>'
  : by === 'ki' ? '<span class="ki-badge" title="Vom Sprachmodell formuliert">KI</span>' : '<span class="ops-by" title="Aus Kennzahlen zusammengesetzt (ohne Sprachmodell)">Vorlage</span>');

/** Aufruf aus admin.js: isActive() sagt, ob der Bereich gerade sichtbar ist */
export function initOps(isActive) { active = isActive; }

export function opsHtml() {
  styleDirty = false;   // Bereich wird neu aufgebaut: Formular „Ton und Länge“ zeigt wieder die gespeicherten Werte
  return `<div class="ops">
    <div class="card ops-status-card"><h2 class="card-h"><span class="ops-h-t">${icon('chip')} KI-Status</span><button type="button" class="btn ghost small" data-a="opsReload" aria-label="KI-Status aktualisieren">${icon('refresh')}<span>Aktualisieren</span></button></h2>
      <div class="body" id="opsStatus" aria-live="polite">${ops ? statusBody() : '<p class="muted">Lade …</p>'}</div></div>
    ${marktSlotHtml()}
    <div class="ops-cols">
      <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('today')} Tageszusammenfassung</span></h2><div class="body" id="opsSummary">${ops ? summaryBody() : ''}</div></div>
      <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('megaphone')} Ankündigung entwerfen</span></h2><div class="body">${draftForm()}<div id="opsDrafts" class="ops-drafts"></div></div></div>
    </div>
    <div class="card ops-probe-card"><h2 class="card-h"><span class="ops-h-t">${icon('target')} Probelauf</span></h2>
      <div class="body" id="opsProbe">${ops ? probeBody() : ''}</div></div>
    <details class="card ops-style-card ad-card-fold" data-fold="opsStyle"${A.folds.opsStyle ? ' open' : ''}><summary class="card-h"><span class="ops-h-t">${icon('wrench')} Ton und Länge</span><small class="muted">selten geändert · aufklappen</small></summary>
      <div class="body" id="opsStyle"></div></details></div>`;
}

export async function loadOps() {
  loadMarkt();
  try { ops = await api('/api/admin/ops'); } catch (e) { toast(e.message, 'err'); return; }
  if (A.att) { A.att.ops = ops; if (active()) refreshHead(); }   // Statuskopf (adminhead.js) mit frischen Zahlen
  draw();
}

function draw() {
  if (!ops || !$('#opsStatus')) return;
  patch($('#opsStatus'), statusBody());
  patch($('#opsSummary'), summaryBody());
  drawDrafts();
  patch($('#opsProbe'), probeBody());
  drawStyle();
  schedule();
}

/** Nachfragen, solange ein Modelltext aussteht (höchstens ~90 s); sonst Status alle 10 s auffrischen */
function schedule() {
  clearTimeout(pollT);
  if (!active()) return;
  if (ops.pending && pollN < 60) { pollN++; pollT = setTimeout(loadOps, 1500); return; }
  pollN = 0;
  pollT = setTimeout(() => { if (active()) loadOps(); }, 10_000);
  clearInterval(tickT);
  if (ops.status?.breaker?.open) tickT = setInterval(() => { const el = $('#opsBreakerLeft'); if (!el || !active()) { clearInterval(tickT); return; } el.textContent = countdown(ops.status.breaker.until - Date.now()); }, 1000);
}

// ---------------------------------------------------------------- Status
function hero(st) {
  if (st.offline) return { cls: 'off', pic: 'plug', title: 'Sprachmodell aus – nur Offline-Texte', text: 'Der Schalter unter Einstellungen (KI-Auswertung) ist an: Es gehen keine Anfragen ans Modell, alle Texte kommen aus dem Offline-Bestand. Je Zweck stehen unten Zahl und Wiederholungsquote der Offline-Texte.' };
  if (!st.configured) return { cls: 'off', pic: 'plug', title: 'Kein Sprachmodell eingerichtet', text: 'Alle KI-Funktionen laufen mit Vorlagen aus den Spieldaten. Einrichten unter <button type="button" class="link-btn" data-goto="settings" data-gocat="news">Einstellungen → KI-Auswertung</button>.' };
  if (st.breaker.open) return { cls: 'bad', pic: 'plug', title: 'Sicherung ausgelöst – Vorlagen aktiv', text: `Nach ${int(st.breaker.fails)} Fehlschlägen in Folge ist das Modell gesperrt. Nächste Probeanfrage in <b id="opsBreakerLeft" class="num">${countdown(st.breaker.until - Date.now())}</b>.${st.breaker.lastError ? ` Letzter Fehler: <span class="down">${esc(st.breaker.lastError)}</span>.` : ''}` };
  if (st.breaker.fails) return { cls: 'warn', pic: 'robot', title: `Modell ${ops.model ? `„${esc(ops.model)}“ ` : ''}antwortet unzuverlässig`, text: `${int(st.breaker.fails)} Fehlschlag${st.breaker.fails === 1 ? '' : 'e'} in Folge${st.breaker.lastError ? ` (${esc(st.breaker.lastError)})` : ''}. Die Sicherung löst bei weiteren Fehlern aus.` };
  return { cls: 'ok', pic: 'robot', title: `Modell ${ops.model ? `„${esc(ops.model)}“ ` : ''}bereit`, text: 'Texte werden vom Sprachmodell formuliert; bei Ausfall springen die Vorlagen ein.' };
}

function statusBody() {
  const st = ops.status;
  const h = hero(st);
  const t = st.totals;
  const kpi = (label, v, sub = '') => `<div><small>${label}</small><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  // auffällige Zwecke zuerst (Fehler, ohne Text, viele Wiederholungen, Ablehnungen, Budget voll), dann die meistgenutzten
  const flag = (p) => (p.failed ? 4 : 0) + (p.off?.fehlschlag ? 4 : 0) + ((p.off?.quote ?? 0) > 0.1 ? 2 : 0) + ((p.rejects ?? []).length ? 2 : 0) + (p.perHour && p.used >= p.perHour ? 1 : 0);
  const sorted = [...st.purposes].map((p, i) => ({ p, i, f: flag(p), u: p.ok + p.fallback + (p.off?.n ?? 0) })).sort((a, b) => b.f - a.f || b.u - a.u || a.i - b.i);
  const nFlag = sorted.filter((x) => x.f).length;
  const limit = Math.max(10, nFlag);
  const visible = allP || sorted.length <= limit + 1 ? sorted : sorted.slice(0, limit);
  const moreBtn = sorted.length > limit + 1 ? `<button type="button" class="td-more ad-more" data-a="opsMoreP" aria-expanded="${allP}">${allP ? 'Weniger anzeigen' : `Alle ${int(sorted.length)} Zwecke anzeigen <span class="muted">(${int(sorted.length - visible.length)} weitere, unauffällig)</span>`}</button>` : '';
  const rows = visible.map(({ p }) => {
    const share = p.perHour ? Math.min(1, p.used / p.perHour) : 0;
    const total = p.ok + p.fallback;
    return `<li class="ops-p${p.perHour ? '' : ' off'}">
      <div class="ops-p-h"><b>${esc(p.label)}</b><span class="muted small">${p.perHour ? `${int(p.used)} / ${int(p.perHour)} je Std.` : 'aus (Budget 0)'}</span></div>
      <div class="ops-bar${share >= 1 ? ' full' : share >= 0.8 ? ' near' : ''}" role="meter" aria-label="Budget ${esc(p.label)}" aria-valuemin="0" aria-valuemax="${int(p.perHour)}" aria-valuenow="${int(p.used)}"><i style="width:${(share * 100).toFixed(1)}%"></i></div>
      <div class="ops-p-s small"><span class="up">${int(p.ok)} KI</span><span>${int(p.fallback)} Vorlage</span><span class="${p.failed ? 'down' : 'muted'}">${int(p.failed)} Fehler</span>
        ${total ? `<span class="muted">${num((p.ok / total) * 100, 0)} % KI</span>` : ''}${p.repaired ? `<span class="muted" title="Satz mit echtem Ort, Geldzahl oder fremder Schrift entfernt statt die Antwort zu verwerfen">${int(p.repaired)} repariert</span>` : ''}${p.retried ? `<span class="muted" title="Nach einer Ablehnung einmal mit dem Grund als Hinweis neu gefragt; übernommen = die zweite Antwort hat die Prüfung bestanden">${int(p.retried)} zweiter Versuch${p.rescued ? `, ${int(p.rescued)} übernommen` : ''}</span>` : ''}${p.lastMs ? `<span class="muted">zuletzt ${num(p.lastMs / 1000, 1)} s${p.lastAt ? `, ${ago(p.lastAt)}` : ''}</span>` : ''}</div>
      ${p.off?.n ? `<div class="ops-p-s small"><span class="muted" title="Texte aus dem Offline-Bestand; Wiederholung = Text enthielt einen Satz aus den letzten Texten desselben Zwecks">${int(p.off.n)} offline</span>${p.off.quote != null ? `<span class="${p.off.quote > 0.1 ? 'down' : 'muted'}">${num(p.off.quote * 100, 0)} % Wiederholung</span>` : ''}${p.off.fehlschlag ? `<span class="down">${int(p.off.fehlschlag)} ohne Text</span>` : ''}</div>` : ''}
      ${rejectsHtml(p)}
      <div class="ops-p-f"><button type="button" class="btn ghost small" data-a="opsProbe" data-purpose="${esc(p.name)}" ${p.probe && !probing ? '' : 'disabled'} title="${p.probe ? 'Beispielanfrage an das Modell schicken und Vorlage, Antwort und Prüfung vergleichen' : 'Noch keine Beispieldaten für diesen Zweck'}">${icon('target')}<span>${probing === p.name ? 'Prüfe …' : 'Probelauf'}</span></button></div></li>`;
  }).join('');
  const canReset = st.configured && (st.breaker.open || st.breaker.fails > 0);
  return `<div class="ops-hero ${h.cls}">${art(h.pic, { cls: 'ops-hero-pic' })}<div><b class="ops-hero-t">${h.title}</b><p class="small">${h.text}</p></div></div>
    <div class="kpis ops-kpis">
      ${kpi('Sicherung', st.configured ? (st.breaker.open ? '<span class="down">ausgelöst</span>' : '<span class="up">in Ordnung</span>') : '<span class="muted">–</span>', st.breaker.opened ? `${int(st.breaker.opened)}× ausgelöst` : '')}
      ${kpi('Warteschlange', int(st.queue), `${int(st.running)} läuft`)}
      ${kpi('Antworten', int(t.ok), `${int(t.cached)} aus Zwischenspeicher`)}
      ${kpi('Fehler', `<span class="${t.failed ? 'down' : ''}">${int(t.failed)}</span>`, t.unusable ? `davon ${int(t.unusable)} unbrauchbar (Modell erreichbar)` : 'unbrauchbar oder Ausfall')}
      ${kpi('Abgewiesen', int(t.rejected + t.dropped), `${int(t.rejected)} Sperre/Budget · ${int(t.dropped)} verdrängt`)}
      ${t.retried ? kpi('Zweiter Versuch', int(t.retried), `${int(t.rescued ?? 0)} übernommen`) : ''}
    </div>
    <div class="admin-actions ops-actions">
      <button type="button" class="btn" data-a="opsTest" ${testing ? 'disabled aria-busy="true"' : ''}>${icon('bolt')}<span>${testing ? 'Teste Verbindung …' : 'Verbindung testen'}</span></button>
      <button type="button" class="btn ghost" data-a="opsReset" ${canReset ? '' : 'disabled'} title="${canReset ? 'Sperre aufheben, nächste Anfrage geht sofort ans Modell' : 'Die Sicherung ist nicht ausgelöst'}">${icon('repeat')}<span>Sicherung zurücksetzen</span></button>
    </div>
    ${st.lastUnusable ? `<p class="small muted">Letzte unbrauchbare Antwort: ${esc(st.lastUnusable)}</p>` : ''}
    ${testHtml()}
    ${topRejectsHtml(st.purposes)}
    <h3 class="h4">Zwecke <span class="muted small">(Budget je Stunde, seit Serverstart${nFlag ? ` · ${int(nFlag)} auffällig, oben` : ' · auffällige stehen oben'})</span></h3>
    ${rows ? `<ul class="ops-plist">${rows}</ul>${moreBtn}` : '<p class="muted small">Noch keine Zwecke angemeldet.</p>'}`;
}

/** Ablehnungsstatistik eines Zwecks: Gründe mit Anzahl und letztem Beispiel (aufklappbar) */
function rejectsHtml(p) {
  const list = p.rejects ?? [];
  if (!list.length) return '';
  const n = (k) => list.filter((r) => (r.kind ?? 'abgelehnt') === k).reduce((a, r) => a + r.n, 0);
  const parts = Object.entries(REJ_KIND).map(([k, l]) => [n(k), l]).filter(([c]) => c).map(([c, l]) => `<span class="ops-rej-n num">${int(c)}</span> ${l}`);
  return `<details class="ops-rej"><summary>${parts.join(' · ')} <span class="muted">– häufigster Grund: ${esc(list[0].reason)}</span></summary>
    <ul>${list.map((r) => `<li><b class="num">${int(r.n)}×</b><span><span class="ops-rej-k k-${esc(r.kind ?? 'abgelehnt')}">${REJ_KIND[r.kind] ?? 'abgelehnt'}</span> ${esc(r.reason)}${r.example ? ` <span class="muted">– zuletzt ${esc(r.example)}</span>` : ''}</span></li>`).join('')}</ul></details>`;
}
/** Häufigste Ablehnungsgründe über alle Zwecke: Grund, Art, Anzahl und die Zwecke mit den meisten Fällen */
function topRejectsHtml(purposes) {
  const by = new Map();
  for (const p of purposes) {
    for (const r of p.rejects ?? []) {
      const key = `${r.kind ?? 'abgelehnt'}|${r.reason}`;
      const x = by.get(key) ?? { kind: r.kind ?? 'abgelehnt', reason: r.reason, n: 0, where: [] };
      x.n += r.n;
      x.where.push([p.label, r.n, r.example]);
      by.set(key, x);
    }
  }
  const top = [...by.values()].sort((a, b) => b.n - a.n).slice(0, 8);
  if (!top.length) return '';
  const total = [...by.values()].reduce((a, x) => a + x.n, 0);
  const rows = top.map((x) => {
    const where = x.where.sort((a, b) => b[1] - a[1]);
    const ex = where.find((w) => w[2])?.[2];
    return `<tr><td class="num">${int(x.n)}</td><td><span class="ops-rej-k k-${esc(x.kind)}">${REJ_KIND[x.kind] ?? 'abgelehnt'}</span> ${esc(x.reason)}${ex ? ` <span class="muted small">– zuletzt ${esc(ex)}</span>` : ''}</td>
      <td class="small">${where.slice(0, 3).map((w) => `${esc(w[0])} <span class="muted num">(${int(w[1])})</span>`).join(', ')}${where.length > 3 ? ` <span class="muted">+${int(where.length - 3)}</span>` : ''}</td></tr>`;
  }).join('');
  return `<h3 class="h4">Häufigste Ablehnungsgründe <span class="muted small">(${int(total)} seit Serverstart, alle Zwecke)</span></h3>
    <div class="scroll-x"><table class="small ops-rej-top"><thead><tr><th class="num">Anzahl</th><th>Grund</th><th>Zwecke (meiste Fälle)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
/** getrennte Fälle der Statistik: Prüfung abgelehnt, Antwort unbrauchbar, Ausfall */
const REJ_KIND = { abgelehnt: 'abgelehnt', unbrauchbar: 'unbrauchbar', ausfall: 'Ausfall' };

// ---------------------------------------------------------------- Probelauf
const SOURCE = { beispiel: 'Beispiel aus den aktuellen Spieldaten', letzte: 'letzte echte Anfrage dieses Zwecks' };
function probeBody() {
  const ps = ops.status.purposes;
  const can = ps.filter((p) => p.probe);
  const head = `<p class="small muted ops-probe-intro">Je Zweck geht eine Beispielanfrage direkt an das Modell – am Stundenbudget vorbei, ohne etwas im Spiel zu ändern. Nebeneinander stehen Vorlage, Rohantwort und das Ergebnis der Prüfung.</p>
    <div class="admin-actions"><button type="button" class="btn" data-a="opsProbeAll" ${can.length && !probing ? '' : 'disabled'}>${icon('target')}<span>${probeQueue.length || probing ? `Prüfe … (${int(probeQueue.length + (probing ? 1 : 0))} offen)` : `Alle ${int(can.length)} Zwecke nacheinander prüfen`}</span></button>
      ${probes.size ? '<button type="button" class="btn ghost small" data-a="opsProbeClear">Ergebnisse leeren</button>' : ''}</div>`;
  if (!probes.size && !probing) return `${head}<p class="muted small ops-empty">${icon('info')} Noch kein Probelauf. Einzelne Zwecke startest du oben in der Liste unter KI-Status.</p>`;
  const run = probing && !probes.has(probing) ? `<article class="ops-pr is-run" aria-busy="true"><div class="ops-pr-h"><b>${esc(ps.find((p) => p.name === probing)?.label ?? probing)}</b><span class="ops-by ops-pending"><span class="ops-dots" aria-hidden="true"><i></i><i></i><i></i></span>Modell antwortet …</span></div></article>` : '';
  return `${head}<div class="ops-prs" aria-live="polite">${run}${[...probes.values()].map(probeHtml).join('')}</div>`;
}

function probeHtml(r) {
  const state = r.busy ? 'off' : !r.configured || (!r.prompt && r.error) ? 'off' : r.ok ? 'ok' : 'bad';
  const chip = r.busy ? 'Besetzt' : !r.prompt ? 'Keine Beispieldaten' : !r.configured ? 'Ohne Modell' : r.ok ? 'Geprüft – würde übernommen'
    : r.kind === 'unbrauchbar' ? 'Unbrauchbar – Vorlage bleibt' : r.kind === 'abgelehnt' ? 'Prüfung abgelehnt – Vorlage bleibt' : 'Ausfall – Vorlage bleibt';
  const meta = [r.ms != null ? `Dauer ${num(r.ms / 1000, 1)} s` : '', r.source ? SOURCE[r.source] ?? '' : '', r.at ? when(r.at) : ''].filter(Boolean).join(' · ');
  const box = (title, body, cls = '') => `<section class="ops-pr-c ${cls}"><h4>${title}</h4>${body}</section>`;
  const para = (t) => (t ? `<p>${esc(t)}</p>` : '<p class="muted">–</p>');
  const result = r.ok ? box('Geprüfter Text', para(r.text), 'is-ok')
    : r.reason ? box(r.kind === 'unbrauchbar' ? 'Unbrauchbar' : 'Ablehnungsgrund', `<p class="down"><b>${esc(r.reason)}</b></p><p class="muted small">Im Spiel bliebe die Vorlage stehen.</p>`, 'is-bad')
      : box(r.configured ? 'Fehler' : 'Rückweg', `<p class="${r.configured ? 'down' : 'muted'}">${esc(r.error ?? 'keine Antwort')}</p>`, r.configured ? 'is-bad' : '');
  const prompt = r.prompt ? `<details class="ops-pr-prompt"><summary>Prompt anzeigen <span class="muted small num">(${int(r.prompt.system.length + r.prompt.user.length)} Zeichen)</span></summary>
      <h5>System</h5><pre>${esc(r.prompt.system)}</pre><h5>Anfrage</h5><pre>${esc(r.prompt.user)}</pre></details>` : '';
  return `<article class="ops-pr is-${state}" id="opsPr-${esc(r.purpose)}">
    <div class="ops-pr-h"><b>${esc(r.label ?? r.purpose)}</b><span class="ops-pr-chip">${chip}</span>${meta ? `<span class="muted small">${meta}</span>` : ''}</div>
    ${r.prompt ? `<div class="ops-pr-grid">${box('Vorlage', para(r.template))}${box('Rohantwort', r.raw != null ? `<pre>${esc(r.raw)}</pre>` : '<p class="muted">–</p>')}${result}</div>` : `<p class="small muted">${esc(r.error ?? '')}</p>`}
    ${prompt}</article>`;
}

async function runProbe(purpose) {
  probing = purpose;
  probes.delete(purpose);
  draw();
  let r;
  try { r = await api('/api/admin/llm/probe', { method: 'POST', body: { purpose } }); if (r.status) ops.status = r.status; }
  catch (e) { r = { purpose, ok: false, configured: true, error: e.message }; }
  probing = null;
  if (!r.busy) {
    // neuestes Ergebnis zuerst
    const rest = [...probes].filter(([k]) => k !== purpose);
    probes.clear();
    probes.set(purpose, r);
    for (const [k, v] of rest) probes.set(k, v);
  }
  if (probeQueue.length) { runProbe(probeQueue.shift()); return; }
  draw();
}

// ---------------------------------------------------------------- Ton und Länge
function drawStyle(force = false) {
  const el = $('#opsStyle');
  if (!el || !ops.style || (styleDirty && !force)) return;
  if (!force && el.dataset.sig === JSON.stringify(ops.style)) return;
  el.dataset.sig = JSON.stringify(ops.style);
  el.innerHTML = styleBody();
}

function styleBody() {
  const s = ops.style;
  const opt = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const rows = s.funcs.map((f) => `<div class="ops-st-row" role="group" aria-label="${esc(f.label)}">
      <b class="ops-st-l">${esc(f.label)}</b>
      <label class="ops-st-f"><span class="small muted">Ton</span><select data-k="${esc(f.keys.tone)}" name="${esc(f.keys.tone)}">${opt(s.tones, f.tone)}</select></label>
      <label class="ops-st-f"><span class="small muted">Länge</span><select data-k="${esc(f.keys.len)}" name="${esc(f.keys.len)}">${opt(s.lengths, f.len)}</select></label>
      <label class="ops-st-f ops-st-hint"><span class="small muted">Stilwunsch (optional) <span class="num" data-hcount="${esc(f.keys.hint)}">${int(f.hint.length)} / ${int(s.hintMax)}</span></span>
        <input data-k="${esc(f.keys.hint)}" name="${esc(f.keys.hint)}" maxlength="${int(s.hintMax)}" value="${esc(f.hint)}" placeholder="z. B. kurze Sätze, keine Fremdwörter" autocomplete="off"></label></div>`).join('');
  return `<form id="opsStyleForm" class="ops-style">
    <p class="small muted">Gilt nur für Texte vom Sprachmodell; Vorlagen ändern sich nicht. „Wie vorgesehen“ und „Mittel“ lassen den Prompt unverändert. Der Stilwunsch wird als solcher gekennzeichnet und ändert keine Regeln.</p>
    <div class="ops-st-list">${rows}</div>
    <div class="field ops-st-round"><label for="opsRound">Zahlenprüfung der Presse: gerundete Zahlen erlauben bis</label>
      <span class="ops-st-num"><input id="opsRound" name="${esc(s.round.key)}" type="number" inputmode="decimal" min="${s.round.min}" max="${s.round.max}" step="0.5" value="${esc(String(s.round.value))}"><span>%</span></span>
      <small class="muted">Beispiel: Bei 2 % ist „rund 10.000“ für 10.123 erlaubt, „10.200“ nicht (keine Rundung). 0 = nur exakte Zahlen.</small></div>
    <div class="admin-actions"><button type="submit" class="btn">${icon('check')}<span>Speichern</span></button><button type="button" class="btn ghost" data-a="opsStyleReset" ${styleDirty ? '' : 'disabled'}>Änderungen verwerfen</button></div></form>`;
}

async function saveStyle(form) {
  const game = {};
  for (const el of form.querySelectorAll('select[name], input[name]')) game[el.name] = el.type === 'number' ? Number(el.value) : el.value;
  try {
    await api('/api/admin/settings', { method: 'PUT', body: { game } });
    styleDirty = false;
    toast('Ton und Länge gespeichert – gilt ab der nächsten Anfrage.', 'ok');
    await loadOps();
    drawStyle(true);
  } catch (e) { toast(e.message, 'err'); }
}

function testHtml() {
  if (!testRes) return '';
  const r = testRes;
  if (r.ok) return `<p class="ops-test ok small" role="status">${icon('check')}<span><b>Verbindung steht</b> – Antwort in ${num(r.ms / 1000, 1)} s${r.model ? ` von „${esc(r.model)}“` : ''}: „${esc(r.reply)}“${r.json ? '' : ' <span class="muted">(kein JSON – die Texte werden trotzdem geprüft)</span>'}${r.status?.breaker?.open ? ' · Die Sicherung ist noch ausgelöst – jetzt zurücksetzen?' : ''}${r.saved ? '' : ' · Hinweis: Das Modell ist in den Einstellungen abgeschaltet.'}</span></p>`;
  if (!r.configured) return `<p class="ops-test small" role="status">${icon('info')}<span>Kein Sprachmodell eingerichtet – Endpunkt und Modell unter <button type="button" class="link-btn" data-goto="settings" data-gocat="news">Einstellungen → KI-Auswertung</button> eintragen.</span></p>`;
  return `<p class="ops-test bad small" role="alert">${icon('warn')}<span><b>Keine Verbindung</b>${r.ms != null ? ` nach ${num(r.ms / 1000, 1)} s` : ''}: ${esc(r.error)}. Das Spiel läuft mit Vorlagen weiter.</span></p>`;
}

// ---------------------------------------------------------------- Tageszusammenfassung
function summaryBody() {
  const s = ops.summary;
  const pts = [...s.points].sort((a, b) => ['alert', 'warn', 'info', 'ok'].indexOf(a.tone) - ['alert', 'warn', 'info', 'ok'].indexOf(b.tone));
  const stamp = s.preview ? 'Vorschau aus den aktuellen Kennzahlen' : `${s.auto ? 'Automatisch nach Handelsschluss' : 'Erstellt'} ${when(s.at)}`;
  return `<div class="ops-sum-h"><b class="ops-sum-t">${esc(s.title)}</b>${s.preview ? '' : byBadge(s.by, s.pending)}</div>
    <p class="muted small">${stamp}${ops.llm.summary ? '' : ' · Sprachmodell für die Zusammenfassung abgeschaltet'}</p>
    ${s.preview ? '' : `<p class="ops-sum-text${s.pending ? ' is-pending' : ''}">${esc(s.text)}</p>`}
    <ul class="ops-points">${pts.map((p) => `<li class="t-${p.tone}"><span class="ops-dot" aria-hidden="true"></span><span class="sr">${TONE[p.tone]}: </span><b>${esc(p.area)}</b><span>${esc(p.text)}${p.mw ? ' <button type="button" class="link-btn mw-det" data-goto="ki" data-goanchor="mwAdmin">Details</button>' : ''}</span></li>`).join('')}</ul>
    <div class="admin-actions"><button type="button" class="btn" data-a="opsSummary" ${s.pending ? 'disabled' : ''}>${icon('sparkles')}<span>${s.preview ? 'Zusammenfassung erstellen' : 'Neu erstellen'}</span></button>
      <span class="muted small">${ops.status.available && ops.llm.summary ? 'Kennzahlen sofort, Text vom Sprachmodell kommt nach.' : 'Ohne Sprachmodell: Kennzahlenliste.'}</span></div>`;
}

// ---------------------------------------------------------------- Entwürfe
function draftForm() {
  const kinds = ops?.kinds ?? { wartung: 'Wartung', saison: 'Saisonende', markt: 'Marktlage', neuerung: 'Neuerung im Spiel', frei: 'Freier Hinweis' };
  return `<form id="opsDraftForm" class="ops-form">
    <fieldset class="ops-kinds"><legend class="small muted">Anlass</legend>${Object.entries(kinds).map(([k, l]) => `<label class="ops-kind"><input type="radio" name="opsKind" value="${esc(k)}" ${k === kind ? 'checked' : ''}><span>${icon(KIND_ICON[k] ?? 'megaphone')}${esc(l)}</span></label>`).join('')}</fieldset>
    <div class="field"><label for="opsNote">Stichpunkte (optional)</label><input id="opsNote" maxlength="200" placeholder="z. B. Neustart heute um 20 Uhr, etwa 5 Minuten" autocomplete="off"></div>
    <button type="submit" class="btn">${icon('sparkles')}<span>Entwurf erstellen</span></button>
    <p class="muted small">Entwürfe werden nie automatisch verschickt. Du kannst sie bearbeiten und dann als Durchsage an alle senden.</p></form>`;
}

function draftSig(d) { return `${d.by}|${d.pending}|${d.text}`; }
function draftHtml(d) {
  return `<div class="ops-draft-h"><span class="ops-kind-l">${icon(KIND_ICON[d.kind] ?? 'megaphone')}${esc(d.kindLabel)}</span>${byBadge(d.by, d.pending)}<span class="muted small">${when(d.at)}</span></div>
    <label class="sr" for="opsT${d.id}">Text der Durchsage</label>
    <textarea id="opsT${d.id}" data-k="opsT${d.id}" maxlength="300" rows="4" ${d.pending ? 'readonly aria-busy="true"' : ''}>${esc(d.text)}</textarea>
    <div class="ops-draft-f"><small class="muted num" data-count="${d.id}">${int(d.text.length)} / 300</small>
      <button type="button" class="btn ghost small" data-a="opsCopy" data-id="${d.id}" ${d.pending ? 'disabled' : ''}>Kopieren</button>
      <button type="button" class="btn ghost small" data-a="opsDel" data-id="${d.id}" aria-label="Entwurf verwerfen">${icon('trash')}<span>Verwerfen</span></button>
      <button type="button" class="btn small" data-a="opsSend" data-id="${d.id}" ${d.pending ? 'disabled' : ''}>${icon('megaphone')}<span>Als Durchsage senden …</span></button></div>`;
}
/** Entwürfe einzeln abgleichen, damit Bearbeitungen in fertigen Entwürfen beim Nachfragen erhalten bleiben */
function drawDrafts() {
  const box = $('#opsDrafts');
  if (!box) return;
  const ids = new Set(ops.drafts.map((d) => String(d.id)));
  for (const el of [...box.children]) if (!ids.has(el.dataset.draft)) el.remove();
  let prev = null;
  for (const d of ops.drafts) {
    let el = box.querySelector(`[data-draft="${d.id}"]`);
    if (!el) {
      el = document.createElement('article');
      el.className = 'ops-draft';
      el.dataset.draft = String(d.id);
      if (prev) prev.after(el); else box.prepend(el);
    }
    const sig = draftSig(d);
    if (el.dataset.sig !== sig) { el.dataset.sig = sig; el.classList.toggle('is-ki', d.by === 'ki'); el.innerHTML = draftHtml(d); }
    prev = el;
  }
  if (!ops.drafts.length) box.innerHTML = `<p class="muted small ops-empty">${icon('inbox')} Noch keine Entwürfe.</p>`;
  else box.querySelector('.ops-empty')?.remove();
}

// ---------------------------------------------------------------- Bedienung
async function runTest() {
  testing = true; draw();
  try { testRes = await api('/api/admin/llm/test', { method: 'POST', body: {} }); if (testRes.status) ops.status = testRes.status; }
  catch (e) { testRes = { ok: false, configured: true, error: e.message }; }
  testing = false; draw();
}

/** Klicks auf data-a="ops…" aus admin.js weitergereicht */
export async function opsClick(act, a) {
  if (act === 'opsReload') { testRes = null; await loadOps(); }
  else if (act === 'opsTest') runTest();
  else if (act === 'opsMoreP') { allP = !allP; draw(); }
  else if (act === 'opsProbe') {
    if (probing) return;
    await runProbe(a.dataset.purpose);
    const el = document.getElementById(`opsPr-${a.dataset.purpose}`);
    el?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } else if (act === 'opsProbeAll') {
    if (probing) return;
    probeQueue = ops.status.purposes.filter((p) => p.probe).map((p) => p.name);
    if (probeQueue.length) runProbe(probeQueue.shift());
  } else if (act === 'opsProbeClear') { probes.clear(); draw(); }
  else if (act === 'opsStyleReset') { styleDirty = false; drawStyle(true); }
  else if (act === 'opsReset') {
    try { ops.status = await api('/api/admin/llm/reset', { method: 'POST', body: {} }); toast('Sicherung zurückgesetzt – die nächste Anfrage geht wieder ans Modell.', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
  } else if (act === 'opsSummary') {
    try { ops = await api('/api/admin/ops/summary', { method: 'POST', body: {} }); pollN = 0; draw(); } catch (e) { toast(e.message, 'err'); }
  } else if (act === 'opsDel') {
    try { ops = await api(`/api/admin/ops/draft/${encodeURIComponent(a.dataset.id)}`, { method: 'DELETE' }); draw(); } catch (e) { toast(e.message, 'err'); }
  } else if (act === 'opsCopy') {
    const t = $(`#opsT${a.dataset.id}`)?.value ?? '';
    try { await navigator.clipboard.writeText(t); toast('Text kopiert.', 'ok'); } catch { $(`#opsT${a.dataset.id}`)?.select(); toast('Kopieren nicht erlaubt – Text ist markiert.', 'info'); }
  } else if (act === 'opsSend') {
    const text = ($(`#opsT${a.dataset.id}`)?.value ?? '').trim();
    if (text.length < 3) { toast('Der Text ist zu kurz.', 'err'); return; }
    if (!(await ask({ title: 'Durchsage an alle Spieler senden?', text: `„${text}“`, ok: 'Senden' }))) return;
    try { await api('/api/admin/action', { method: 'POST', body: { action: 'broadcast', value: text } }); toast('Durchsage gesendet.', 'ok'); } catch (e) { toast(e.message, 'err'); }
  }
}

/** Formular „Entwurf erstellen“; synchron true/false, damit admin.js weiß, ob das Absenden erledigt ist */
export function opsSubmit(e) {
  if (e.target.id === 'opsStyleForm') { e.preventDefault(); saveStyle(e.target); return true; }
  if (e.target.id !== 'opsDraftForm') return false;
  e.preventDefault();
  kind = e.target.querySelector('input[name="opsKind"]:checked')?.value ?? 'frei';
  const note = $('#opsNote').value.trim();
  api('/api/admin/ops/draft', { method: 'POST', body: { kind, note } })
    .then((r) => { ops = r; $('#opsNote').value = ''; pollN = 0; draw(); })
    .catch((err) => toast(err.message, 'err'));
  return true;
}

export function opsInput(e) {
  if (e.target.closest?.('#opsStyleForm')) {
    if (!styleDirty) { styleDirty = true; const b = document.querySelector('[data-a="opsStyleReset"]'); if (b) b.disabled = false; }
    const hc = e.target.name && document.querySelector(`[data-hcount="${CSS.escape(e.target.name)}"]`);
    if (hc) hc.textContent = `${int(e.target.value.length)} / ${int(ops?.style?.hintMax ?? 300)}`;
    return true;
  }
  const m = /^opsT(\d+)$/.exec(e.target.id ?? '');
  if (!m) return false;
  const c = document.querySelector(`[data-count="${m[1]}"]`);
  if (c) c.textContent = `${int(e.target.value.length)} / 300`;
  return true;
}
