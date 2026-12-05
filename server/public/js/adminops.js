// Admin: KI-Leitstand – Status des Sprachmodells (Sicherung, Warteschlange, Zwecke), Verbindungstest,
// Tageszusammenfassung und Entwürfe für Ankündigungen (opsdesk.js auf dem Server).
// Alles funktioniert auch ohne Modell: Zusammenfassung und Entwürfe kommen dann aus Vorlagen.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, when, ago, countdown, patch } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';

let ops = null;          // Antwort von GET /api/admin/ops
let testRes = null;      // letzter Verbindungstest
let testing = false;
let kind = 'wartung';
let pollT = 0, pollN = 0, tickT = 0;
let active = () => false;

const TONE = { alert: 'Alarm', warn: 'Achtung', info: 'Info', ok: 'in Ordnung' };
const KIND_ICON = { wartung: 'wrench', saison: 'season', markt: 'market', neuerung: 'sparkles', frei: 'megaphone' };
const byBadge = (by, pending) => (pending
  ? '<span class="ops-by ops-pending" role="status"><span class="ops-dots" aria-hidden="true"><i></i><i></i><i></i></span>Sprachmodell formuliert …</span>'
  : by === 'ki' ? '<span class="ki-badge" title="Vom Sprachmodell formuliert">KI</span>' : '<span class="ops-by" title="Aus Kennzahlen zusammengesetzt (ohne Sprachmodell)">Vorlage</span>');

/** Aufruf aus admin.js: isActive() sagt, ob der Bereich gerade sichtbar ist */
export function initOps(isActive) { active = isActive; }

export function opsHtml() {
  return `<div class="ops">
    <div class="card ops-status-card"><h2 class="card-h"><span class="ops-h-t">${icon('chip')} KI-Status</span><button type="button" class="btn ghost small" data-a="opsReload" aria-label="KI-Status aktualisieren">${icon('refresh')}<span>Aktualisieren</span></button></h2>
      <div class="body" id="opsStatus" aria-live="polite">${ops ? statusBody() : '<p class="muted">Lade …</p>'}</div></div>
    <div class="ops-cols">
      <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('today')} Tageszusammenfassung</span></h2><div class="body" id="opsSummary">${ops ? summaryBody() : ''}</div></div>
      <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('megaphone')} Ankündigung entwerfen</span></h2><div class="body">${draftForm()}<div id="opsDrafts" class="ops-drafts"></div></div></div>
    </div></div>`;
}

export async function loadOps() {
  try { ops = await api('/api/admin/ops'); } catch (e) { toast(e.message, 'err'); return; }
  draw();
}

function draw() {
  if (!ops || !$('#opsStatus')) return;
  patch($('#opsStatus'), statusBody());
  patch($('#opsSummary'), summaryBody());
  drawDrafts();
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
  const rows = st.purposes.map((p) => {
    const share = p.perHour ? Math.min(1, p.used / p.perHour) : 0;
    const total = p.ok + p.fallback;
    return `<li class="ops-p${p.perHour ? '' : ' off'}">
      <div class="ops-p-h"><b>${esc(p.label)}</b><span class="muted small">${p.perHour ? `${int(p.used)} / ${int(p.perHour)} je Std.` : 'aus (Budget 0)'}</span></div>
      <div class="ops-bar${share >= 1 ? ' full' : share >= 0.8 ? ' near' : ''}" role="meter" aria-label="Budget ${esc(p.label)}" aria-valuemin="0" aria-valuemax="${int(p.perHour)}" aria-valuenow="${int(p.used)}"><i style="width:${(share * 100).toFixed(1)}%"></i></div>
      <div class="ops-p-s small"><span class="up">${int(p.ok)} KI</span><span>${int(p.fallback)} Vorlage</span><span class="${p.failed ? 'down' : 'muted'}">${int(p.failed)} Fehler</span>
        ${total ? `<span class="muted">${num((p.ok / total) * 100, 0)} % KI</span>` : ''}${p.lastMs ? `<span class="muted">zuletzt ${num(p.lastMs / 1000, 1)} s${p.lastAt ? `, ${ago(p.lastAt)}` : ''}</span>` : ''}</div></li>`;
  }).join('');
  const canReset = st.configured && (st.breaker.open || st.breaker.fails > 0);
  return `<div class="ops-hero ${h.cls}">${art(h.pic, { cls: 'ops-hero-pic' })}<div><b class="ops-hero-t">${h.title}</b><p class="small">${h.text}</p></div></div>
    <div class="kpis ops-kpis">
      ${kpi('Sicherung', st.configured ? (st.breaker.open ? '<span class="down">ausgelöst</span>' : '<span class="up">in Ordnung</span>') : '<span class="muted">–</span>', st.breaker.opened ? `${int(st.breaker.opened)}× ausgelöst` : '')}
      ${kpi('Warteschlange', int(st.queue), `${int(st.running)} läuft`)}
      ${kpi('Antworten', int(t.ok), `${int(t.cached)} aus Zwischenspeicher`)}
      ${kpi('Fehler', `<span class="${t.failed ? 'down' : ''}">${int(t.failed)}</span>`, t.unusable ? `davon ${int(t.unusable)} unbrauchbar (Modell erreichbar)` : 'unbrauchbar oder Ausfall')}
      ${kpi('Abgewiesen', int(t.rejected + t.dropped), `${int(t.rejected)} Sperre/Budget · ${int(t.dropped)} verdrängt`)}
    </div>
    <div class="admin-actions ops-actions">
      <button type="button" class="btn" data-a="opsTest" ${testing ? 'disabled aria-busy="true"' : ''}>${icon('bolt')}<span>${testing ? 'Teste Verbindung …' : 'Verbindung testen'}</span></button>
      <button type="button" class="btn ghost" data-a="opsReset" ${canReset ? '' : 'disabled'} title="${canReset ? 'Sperre aufheben, nächste Anfrage geht sofort ans Modell' : 'Die Sicherung ist nicht ausgelöst'}">${icon('repeat')}<span>Sicherung zurücksetzen</span></button>
    </div>
    ${st.lastUnusable ? `<p class="small muted">Letzte unbrauchbare Antwort: ${esc(st.lastUnusable)}</p>` : ''}
    ${testHtml()}
    <h3 class="h4">Zwecke <span class="muted small">(Budget je Stunde, seit Serverstart)</span></h3>
    ${rows ? `<ul class="ops-plist">${rows}</ul>` : '<p class="muted small">Noch keine Zwecke angemeldet.</p>'}`;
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
    <ul class="ops-points">${pts.map((p) => `<li class="t-${p.tone}"><span class="ops-dot" aria-hidden="true"></span><span class="sr">${TONE[p.tone]}: </span><b>${esc(p.area)}</b><span>${esc(p.text)}</span></li>`).join('')}</ul>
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
  const m = /^opsT(\d+)$/.exec(e.target.id ?? '');
  if (!m) return false;
  const c = document.querySelector(`[data-count="${m[1]}"]`);
  if (c) c.textContent = `${int(e.target.value.length)} / 300`;
  return true;
}
