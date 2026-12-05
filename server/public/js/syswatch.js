// Admin-Menü (Team Wache): Karte „Ausfall-Meldungen“ (Protokoll und Einstellungen → Datenpflege) und Liste
// „Mehrfachkonten“ (Bot-Erkennung & Agenten). Server: src/sysalerts.js, src/multiacct.js, Verdrahtung src/syswatch.js.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $$, int, when, ago } from './util.js';
import { icon } from './icons.js';

// ---------------------------------------------------------------- Ausfall-Meldungen
let al = null, alErr = '', alBusy = false;
const KIND = { alarm: ['Störung', 'short'], ok: ['Entwarnung', 'earn'], test: ['Test', 'div'] };
const chTxt = (ch) => Object.entries(ch ?? {}).map(([k, v]) => `${esc(k === 'posteingang' ? 'Posteingang' : k === 'mail' ? 'E-Mail' : k === 'taby' ? 'Taby' : k)}: ${esc(v)}`).join(' · ');

export function sysAlertsHtml() { return `<div class="sys-al" aria-live="polite">${alBody()}</div>`; }

function alBody() {
  const head = `<div class="admin-actions"><button type="button" class="btn ghost small" data-a="sysAlTest" ${alBusy ? 'disabled aria-busy="true"' : ''}>${icon('bell')} ${alBusy ? 'Sende …' : 'Testmeldung senden'}</button>
    <button type="button" class="btn ghost small" data-a="sysAlReload">Aktualisieren</button></div>`;
  if (alErr) return `${head}<p class="err-line">${esc(alErr)}</p>`;
  if (!al) return `${head}<p class="muted small">Lade …</p>`;
  const ways = [al.mail ? 'E-Mail' : null, al.taby ? 'Taby' : null, 'Posteingang'].filter(Boolean).join(', ');
  const act = al.active.length
    ? `<ul class="sys-al-active">${al.active.map((a) => `<li><span class="badge-s short">${esc(a.title)}</span> ${esc(a.text)} <small class="muted">seit ${ago(a.since)}${a.sentAt ? ` · gemeldet ${ago(a.sentAt)}` : ' · noch nicht gemeldet'}</small></li>`).join('')}</ul>`
    : `<p class="sys-al-ok small">${icon('check')} Keine Störung – alles läuft.</p>`;
  const log = al.log.length
    ? `<ul class="plain sys-al-log">${al.log.map((e) => { const [t, c] = KIND[e.kind] ?? [e.kind, '']; return `<li><span class="badge-s ${c}">${esc(t)}</span> <span class="small">${esc(e.text)}</span><small class="block muted">${when(e.ts)}${e.ch && Object.keys(e.ch).length ? ` · ${chTxt(e.ch)}` : ''}</small></li>`; }).join('')}</ul>`
    : '<p class="muted small">Noch keine Meldungen verschickt.</p>';
  return `${head}
    <p class="small">${al.enabled ? `Aktiv · Wege: <b>${esc(ways)}</b> · dieselbe Meldung höchstens alle ${int(al.repeatH)} Std.${al.recovery ? ' · mit Entwarnung' : ''}` : '<b>Ausgeschaltet</b> (Einstellungen → Datenpflege → Ausfall-Meldungen)'}</p>
    ${act}
    <details class="sys-al-more"><summary>Letzte Meldungen (${int(al.log.length)})</summary>${log}</details>
    <p class="muted small">Geprüft wird jede Minute: Sicherung außer Haus, Wiederherstellungsprobe, freier Speicher, Erreichbarkeit des Sprachmodells, Fehler und Dauer des Spieltakts. Fällt der ganze Server aus, meldet ein externer Wächter über <code>/healthz</code> (siehe docs/BETRIEB.md).</p>`;
}
function alPaint() { for (const el of $$('.sys-al')) el.innerHTML = alBody(); }

export async function loadSysAlerts() {
  try { al = await api('/api/admin/sysalerts'); alErr = ''; } catch (e) { alErr = e.message; }
  alPaint();
}

export async function sysAlertsAction(act) {
  if (act === 'sysAlReload') return loadSysAlerts();
  if (act !== 'sysAlTest' || alBusy) return;
  alBusy = true; alPaint();
  try {
    const r = await api('/api/admin/sysalerts/test', { method: 'POST' });
    al = r.view;
    toast(chTxt(r.result) || 'Verschickt.', 'ok', { title: 'Testmeldung verschickt' });
  } catch (e) { toast(e.message, 'err'); }
  alBusy = false; alPaint();
}

// ---------------------------------------------------------------- Mehrfachkonten
let mu = null, muErr = '', showOk = false;
const MARK = { gesehen: ['gesehen', 'halt'], okay: ['okay', 'earn'] };
const scoreCls = (s) => (s >= 70 ? 'hi' : s >= 45 ? 'mid' : 'lo');

export function multiHtml() { return `<div class="card" id="multiAdmin"><h2 class="card-h"><span class="mu-title">${icon('users')} Mehrfachkonten <span class="badge-s short" id="multiCount" ${mu?.open ? '' : 'hidden'}>${int(mu?.open ?? 0)}</span></span> <button type="button" class="btn ghost small" data-a="guardReload">Aktualisieren</button></h2><div class="body mu-body">${muBody()}</div></div>`; }

function muBody() {
  if (muErr) return `<p class="err-line">${esc(muErr)}</p>`;
  if (!mu) return '<p class="muted">Lade …</p>';
  const head = mu.enabled
    ? `<p class="small">Hinweise, keine Sperre: Kontenpaare ab <b>${int(mu.minScore)}</b> Punkten. Gespeichert werden nur Hashes und Zeitpunkte (${int(mu.keepDays)} Tage, derzeit ${int(mu.stored.events)} Einträge zu ${int(mu.stored.accounts)} Konten). Ein als „okay“ markiertes Paar meldet sich erst wieder, wenn sein Punktwert deutlich steigt.</p>`
    : '<p class="small"><b>Ausgeschaltet</b> (Einstellungen → Aufsicht &amp; Sicherheit → Mehrfachkonten).</p>';
  const okN = mu.pairs.filter((p) => p.mark?.mark === 'okay').length;
  const list = mu.pairs.filter((p) => showOk || p.mark?.mark !== 'okay');
  const rows = list.map((p) => {
    const m = p.mark ? MARK[p.mark.mark] : null;
    return `<li class="mu-pair${p.mark ? ` is-${esc(p.mark.mark)}` : ''}">
      <div class="mu-top"><span class="mu-score ${scoreCls(p.score)}" aria-label="${int(p.score)} Punkte">${int(p.score)}</span>
        <b class="mu-names">${esc(p.a.name)}${p.a.banned ? ' <span class="badge-s short">gesperrt</span>' : ''} <span class="muted">und</span> ${esc(p.b.name)}${p.b.banned ? ' <span class="badge-s short">gesperrt</span>' : ''}</b>
        ${m ? `<span class="badge-s ${m[1]}">${esc(m[0])}</span><small class="muted">${esc(p.mark.by)}, ${ago(p.mark.ts)}</small>` : p.wasMarked ? '<span class="badge-s short">wieder auffällig</span>' : '<span class="badge-s">neu</span>'}</div>
      <ul class="mu-sig small">${p.signals.map((s) => `<li><span class="mu-pts">+${int(s.pts)}</span> ${esc(s.label)}${s.detail ? ` <span class="muted">– ${esc(s.detail)}</span>` : ''}</li>`).join('')}</ul>
      <div class="row-actions">
        ${p.mark?.mark !== 'gesehen' ? `<button type="button" class="btn ghost small" data-a="guardMark" data-mark="gesehen" data-key="${esc(p.key)}">Gesehen</button>` : ''}
        ${p.mark?.mark !== 'okay' ? `<button type="button" class="btn ghost small" data-a="guardMark" data-mark="okay" data-key="${esc(p.key)}" data-names="${esc(`${p.a.name} und ${p.b.name}`)}">Okay</button>` : ''}
        ${p.mark ? `<button type="button" class="btn ghost small" data-a="guardMark" data-mark="" data-key="${esc(p.key)}">Markierung entfernen</button>` : ''}
      </div></li>`;
  }).join('');
  return `${head}
    ${list.length ? `<ul class="plain mu-list">${rows}</ul>` : '<p class="muted">Keine auffälligen Kontenpaare.</p>'}
    ${okN ? `<button type="button" class="link-btn small" data-a="guardShowOk">${showOk ? 'Als okay markierte ausblenden' : `${int(okN)} als okay markierte zeigen`}</button>` : ''}
    <details class="small mu-how"><summary>Woran Mehrfachkonten erkannt werden</summary><ul>${Object.values(mu.signals ?? {}).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      <p class="muted">Ein einzelnes Signal ist selten ein Beweis (Familie, WG, Schule, Mobilfunk). Erst mehrere zusammen ergeben einen hohen Punktwert. Sperren nur nach eigener Prüfung, z. B. über die Spielerliste.</p></details>`;
}
function muPaint() {
  for (const el of $$('#multiAdmin .mu-body')) el.innerHTML = muBody();
  for (const b of $$('#multiCount')) { b.hidden = !mu?.open; b.textContent = String(mu?.open ?? 0); }
}

export async function loadMulti() {
  try { mu = await api('/api/admin/multi'); muErr = ''; } catch (e) { muErr = e.message; }
  muPaint();
}

export async function multiAction(act, a) {
  if (act === 'guardReload') return loadMulti();
  if (act === 'guardShowOk') { showOk = !showOk; muPaint(); return; }
  if (act !== 'guardMark') return;
  const mark = a.dataset.mark || null;
  if (mark === 'okay' && !(await ask({ title: `${a.dataset.names} als okay markieren?`, text: 'Das Paar wird ausgeblendet, bis sein Punktwert deutlich steigt (z. B. Geschwister im selben Haushalt).', ok: 'Okay' }))) return;
  try { mu = await api('/api/admin/multi/mark', { method: 'POST', body: { key: a.dataset.key, mark } }); toast('Gespeichert.', 'ok'); } catch (e) { toast(e.message, 'err'); }
  muPaint();
}
