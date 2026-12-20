// Admin-Bereiche „Moderation“, „Protokoll & Betrieb“ und „Fehlerberichte“: gemeldete Nachrichten, Kommentare,
// Aufsichtsfälle, Audit-Log, Sicherungen (herunterladen, wiederherstellen), Testmail und Käfer-Berichte.
import { api, getToken } from './net.js';
import { toast, ask, openModal } from './ui.js';
import { esc, $, int, num, eur, when } from './util.js';
import { icon } from './icons.js';
import { lettersAdminCard, loadLettersAdmin } from './adminexp.js';
import { sysBackupHtml } from './sysbackup.js';
import { sysAlertsHtml } from './syswatch.js';
import { updHtml } from './adminupd.js';
import { A } from './adminbase.js';
import { loadOverview } from './adminoverview.js';
import { diffSettings, goSet, upkeepHtml } from './adminsettings.js';
import { pushAdminHtml } from './adminpush.js';
import { remarkableAdminHtml } from './adminremarkable.js';   // reMarkable: Kopplungen, Versand, Fehler (Betrieb)
import { panel, subtabsHtml } from './admincontrol.js';
import { einkAdminCard } from './admineink.js';   // E-Ink-Infomonitore (Betrieb)
import { diagHtml } from './admindiag.js';   // Diagnose-Export (Betrieb)
import { healthAdminHtml } from './adminhealth.js';   // Marktgesundheit (Betrieb)
import { areaHead, capList, dangerZone, fold, refreshHead } from './adminhead.js';
import { imagesAdminCard } from './adminimg.js';   // eigene Bilder der Spieler   // Team App: Karte „Push-Benachrichtigungen“ (Betrieb)

// ---------------------------------------------------------------- Sicherungen herunterladen / wiederherstellen
export async function downloadBackup(name) {
  try {
    const res = await fetch(`/api/admin/backups/${encodeURIComponent(name)}`, { headers: { authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Download fehlgeschlagen');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e) { toast(e.message, 'err'); }
}
export async function restoreBackup(name) {
  if (!await ask({ title: `Sicherung ${name} wiederherstellen?`, text: 'Der aktuelle Spielstand wird vorher gesichert und dann durch diese Sicherung ersetzt. Alle Spieler laden die Seite neu.', typed: 'WIEDERHERSTELLEN', ok: 'Wiederherstellen', danger: true })) return;
  try {
    const r = await api('/api/admin/backups/restore', { method: 'POST', body: { name, confirm: 'WIEDERHERSTELLEN' } });
    toast(`Wiederhergestellt. Vorheriger Stand gesichert als ${r.before}.`, 'ok', { ms: 9000 });
    await loadOverview();
  } catch (e) { toast(e.message, 'err'); }
}

// ================================================================ Moderation & Protokoll
// Gemeldete Nachrichten zwischen Spielern (privat – nur gemeldete sind hier sichtbar, mit etwas Kontext)

export async function loadDmReports() {
  try { A.dmReports = (await api('/api/admin/dmreports')).list; } catch (e) { A.dmReports = []; toast(e.message, 'err'); }
  const box = $('#dmReports');
  if (box) box.innerHTML = dmReportsHtml();
  if (A.att) { A.att.dm = A.dmReports.length; if (A.sec === 'moderation' || A.sec === 'overview') refreshHead(); }
}
function dmReportsHtml() {
  if (!A.dmReports) return '<p class="muted pad">Lade …</p>';
  if (!A.dmReports.length) return '<p class="muted pad">Keine offenen Meldungen.</p>';
  return A.dmReports.map((r) => `<div class="dmr">
    <p class="small"><b>${esc(r.reporter)}</b> meldet eine Nachricht von <b>${esc(r.sender ?? '–')}</b> an ${esc(r.recipient ?? '–')} · ${when(r.ts)}${r.reason ? ` · Grund: ${esc(r.reason)}` : ''}${r.senderMuted ? ' · <span class="down">Absender ist stummgeschaltet</span>' : ''}</p>
    ${r.ai ? `<p class="small spk-hint f-${esc(r.ai.flag)}" role="note">${r.ai.by === 'offline' ? '<span class="ki-badge" title="Feste Musterprüfung ohne Sprachmodell – keine Entscheidung">Regel</span>' : '<span class="ki-badge" title="Hinweis vom Sprachmodell – keine Entscheidung">KI</span>'} Einschätzung: <b>${esc(r.ai.label)}</b>${r.ai.why ? ` – ${esc(r.ai.why)}` : ''} <span class="muted">(nur ein Hinweis; entscheiden musst du)</span></p>` : ''}
    <ol class="dmr-ctx">${r.context.map((c) => `<li class="${c.reported ? 'hit' : ''}${c.deleted ? ' gone' : ''}"><span class="muted small">${when(c.ts)} · ${esc(c.from)}</span><span>${esc(c.text)}</span></li>`).join('')}</ol>
    <div class="btn-row"><button type="button" class="btn ghost small" data-a="dmr" data-op="dismiss" data-id="${Math.trunc(Number(r.id)) || 0}">Unbedenklich</button>
      <button type="button" class="btn sell small" data-a="dmr" data-op="delete" data-id="${Math.trunc(Number(r.id)) || 0}">Nachricht löschen</button>
      <button type="button" class="btn sell small" data-a="dmr" data-op="mute" data-id="${Math.trunc(Number(r.id)) || 0}">Löschen + 24 h stummschalten</button></div></div>`).join('');
}

export function moderationHtml() {
  if (!A.dmReports) setTimeout(loadDmReports, 0);
  setTimeout(loadLettersAdmin, 0);
  // Reihenfolge nach Dringlichkeit: gemeldete Nachrichten, Bilder, Leserbriefe; Kommentare und Verfahren gekürzt
  const cm = capList('comments', A.ov.comments, 8);
  const cs = capList('cases', A.ov.cases, 8);
  const tgt = (t) => { const [k, id] = String(t ?? '').split(':'); return k === 'stock' ? `Aktie ${id}` : k === 'bill' ? 'Gesetzesvorlage' : k === 'clan' ? 'Clan-Pinnwand' : t; };
  return `<div class="card" id="modReports"><h2 class="card-h">Gemeldete Nachrichten <button type="button" class="btn ghost small" data-a="dmrReload">Neu laden</button></h2><div class="body" id="dmReports">${dmReportsHtml()}</div></div>
  <div id="modImages">${imagesAdminCard()}</div><div id="modLetters">${lettersAdminCard}</div>
  <div class="card"><h2 class="card-h">Neueste Kommentare <span class="muted small">${int(A.ov.comments.length)}</span></h2><div class="body flush">
    ${A.ov.comments.length ? `<table class="ad-cards ad-comments"><thead><tr><th>Zeit</th><th>Spieler</th><th>Thema</th><th>Text</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
      ${cm.shown.map((c) => `<tr><td class="small muted" data-l="Zeit">${when(c.ts)}</td><td data-l="Spieler"><b>${esc(c.name)}</b></td><td class="small" data-l="Thema">${esc(tgt(c.target))}</td><td class="ad-wide">${esc(c.text)}</td><td><button type="button" class="btn sell small" data-a="deleteComment" data-id="${esc(c.id)}" data-name="${esc(c.name)}">Löschen</button></td></tr>`).join('')}</tbody></table>${cm.btn}` : '<p class="muted pad">Keine Kommentare.</p>'}
  </div></div>
  <div class="card" id="modCases"><h2 class="card-h">Börsenaufsicht (WiBaFin) – Verfahren <span class="muted small">${int(A.ov.cases.length)}</span></h2><div class="body flush">
    ${A.ov.cases.length ? `<table class="ad-cards"><thead><tr><th>Zeit</th><th>Spieler</th><th>Verstoß</th><th>Details</th><th class="num">Bußgeld</th></tr></thead><tbody>
      ${cs.shown.map((c) => `<tr><td class="small muted" data-l="Zeit">${when(c.ts)}</td><td data-l="Spieler"><b>${esc(c.name)}</b></td><td class="ad-wide" data-l="Verstoß">${esc(c.text)}</td><td class="small ad-wide" data-l="Details">${esc(c.detail)}</td><td class="num" data-l="Bußgeld">${c.fine ? eur(c.fine) : 'Verwarnung'}</td></tr>`).join('')}</tbody></table>${cs.btn}` : '<p class="muted pad">Keine Verfahren.</p>'}
  </div></div>`;
}

export async function logHtml() {
  let audit = [];
  try { audit = await api('/api/admin/audit'); } catch (e) { toast(e.message, 'err'); }
  const fmtDetail = (d) => { try { const o = JSON.parse(d); return Object.entries(o).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · '); } catch { return d; } };
  // Drei Unter-Reiter statt einer langen Seite: Sicherungen, Betrieb (Update, Meldungen, Marktgesundheit, Diagnose, Datenpflege, Push, Testmail), Audit-Log
  const LOG_TABS = [['backup', 'Sicherungen', 'archive'], ['ops', 'Betrieb', 'wrench'], ['audit', 'Audit-Log', 'doc']];
  const bkList = [...(A.ov.backupList ?? [])].sort((a, b) => b.ts - a.ts);
  const bkCap = capList('backups', bkList, 5);
  const auCap = capList('audit', audit, 25);
  return `${subtabsHtml('log', LOG_TABS)}${panel('log', 'backup', `
    <div class="card"><h2 class="card-h">Sicherungen <button type="button" class="btn ghost small" data-a="backup">Jetzt sichern</button></h2><div class="body">
      ${bkList.length ? `<ul class="plain bk-list">${bkCap.shown.map((b) => `<li><span class="bk-name num">${esc(b.name)}</span> <span class="muted small">${when(b.ts)} · ${num(b.size / 1e6, 1)} MB</span>
        <span class="row-actions"><button type="button" class="btn ghost small" data-a="bkDownload" data-name="${esc(b.name)}">${icon('doc')} Herunterladen</button></span></li>`).join('')}</ul>${bkCap.btn}` : '<p class="muted">Noch keine Sicherungen.</p>'}
      ${fold('bkHelp', 'Wo und wie lange Sicherungen liegen', '<p class="muted small">Sicherungen liegen im Datenverzeichnis des Servers (Ordner „backups“). Automatisch nach jedem Handelsschluss (die letzten sieben); Sicherungen vor dem Neuaufsetzen der Börse werden getrennt aufbewahrt (die letzten drei), ebenso die Sicherungen unmittelbar vor Updates („vor-update“, siehe Reiter „Betrieb“ → Update).</p>')}
      ${bkList.length ? dangerZone('bkRestore', `<p class="small">Wiederherstellen ersetzt den laufenden Spielstand (vorher wird automatisch gesichert); alle Spieler laden die Seite neu.</p>
        <ul class="plain bk-list">${bkList.map((b) => `<li><span class="bk-name num">${esc(b.name)}</span> <span class="muted small">${when(b.ts)}</span>
        <span class="row-actions"><button type="button" class="btn sell small" data-a="bkRestore" data-name="${esc(b.name)}">Wiederherstellen …</button></span></li>`).join('')}</ul>`, { hint: 'Spielstand durch eine Sicherung ersetzen' }) : ''}</div></div>
    <div class="card"><h2 class="card-h">Sicherung außer Haus ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${sysBackupHtml()}</div></div>`)}
    ${panel('log', 'ops', `
    <div class="card"><h2 class="card-h">Update ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${updHtml()}</div></div>
    <div class="card"><h2 class="card-h">Ausfall-Meldungen ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${sysAlertsHtml()}</div></div>
    <div class="card" id="mghAdmin"><h2 class="card-h">Marktgesundheit</h2><div class="body">${healthAdminHtml()}</div></div>
    <div class="card"><h2 class="card-h">Diagnose-Export</h2><div class="body">${diagHtml()}</div></div>
    <div class="card"><h2 class="card-h">Datenpflege ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${upkeepHtml()}</div></div>
    ${einkAdminCard()}
    <div class="card"><h2 class="card-h">reMarkable ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${remarkableAdminHtml()}</div></div>
    <div class="grid2">
      <div class="card"><h2 class="card-h">Push-Benachrichtigungen ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${pushAdminHtml() /* Team App */}</div></div>
      <div class="card"><h2 class="card-h">Testmail</h2><div class="body"><div class="inline-form"><label class="sr" for="testTo2">Empfänger</label><input id="testTo2" type="email" placeholder="Empfänger (leer = eigene Adresse)"><button type="button" class="btn ghost" data-a="testmail2">Senden</button></div>
        <p class="muted small">E-Mail-Versand ist ${A.ov.mailEnabled ? 'eingerichtet' : 'nicht eingerichtet (SMTP unter Einstellungen)'}.</p></div></div></div>`)}
    ${panel('log', 'audit', `<div class="card"><h2 class="card-h">Audit-Log <span class="muted small">${int(audit.length)} Einträge</span></h2><div class="body flush">
      ${audit.length ? `<table class="ad-cards"><thead><tr><th>Zeit</th><th>Wer</th><th>Aktion</th><th>Details</th></tr></thead><tbody>${auCap.shown.map((a) => `<tr><td class="small muted" data-l="Zeit">${when(a.ts)}</td><td data-l="Wer"><b>${esc(a.actor)}</b></td><td data-l="Aktion">${esc(a.action)}</td><td class="small ad-wide ad-break">${esc(fmtDetail(a.detail))}</td></tr>`).join('')}</tbody></table>${auCap.btn}` : '<p class="muted pad">Leer.</p>'}
    </div></div>`)}`;
}

export async function sendTestMail(input, kind) {
  if (A.set && Object.keys(diffSettings().patch.smtp ?? {}).length) { toast('Bitte zuerst die geänderten E-Mail-Einstellungen speichern – getestet werden die gespeicherten.', 'info'); return; }
  try {
    const r = await api('/api/admin/testmail', { method: 'POST', body: { to: input?.value.trim() || undefined, kind } });
    if (r.ok) { toast(`Testmail an ${r.to} versendet (Absender ${r.from}).`, 'ok'); return; }
    const m = openModal(`<h2>Testmail fehlgeschlagen</h2><p><b>${esc(r.error)}</b></p><p>${esc(r.hint ?? '')}</p>
      ${r.detail ? `<p class="small muted">Meldung des Servers: <code>${esc(r.detail)}</code></p>` : ''}
      <p class="small muted">iCloud: Server smtp.mail.me.com, Port 587, Verschlüsselung STARTTLS, Benutzer = vollständige iCloud-Adresse, Passwort = app-spezifisches Passwort (account.apple.com → Anmelden und Sicherheit), Absender leer lassen.</p>
      <div class="admin-actions"><button type="button" class="btn" data-close>OK</button></div>`, { label: 'Testmail fehlgeschlagen' });
    m.el.querySelector('[data-close]')?.addEventListener('click', () => m.close());
  } catch (e) { toast(e.message, 'err'); }
}

// ================================================================ Rendern & Navigation
// ---------------------------------------------------------------- Fehlerberichte (Käfer)
let bugs = null;
export async function loadBugs() {
  try { bugs = await api('/api/admin/bugs'); } catch (e) { toast(e.message, 'err'); bugs = { list: [], mailEnabled: false }; }
  const open = bugs.list.filter((b) => !b.done).length;
  const c = $('#bugCount'); if (c) { c.hidden = !open; c.textContent = String(open); }
  if (A.sec === 'bugs') $('#sec-bugs').innerHTML = bugsHtml();
  else if (A.sec === 'overview') refreshHead();
}
/** Kennzahlen für die Statusköpfe (adminhead.js); null, solange nichts geladen ist */
export function bugStats() {
  if (!bugs) return null;
  const open = bugs.list.filter((b) => !b.done);
  return { total: bugs.list.length, open: open.length, new24: open.filter((b) => Date.now() - b.ts < 86_400_000).length, withErrors: open.filter((b) => b.errors > 0).length,
    mailEnabled: !!bugs.mailEnabled, oldest: open.length ? open.reduce((a, b) => (b.ts < a.ts ? b : a)) : null };
}
export function bugsHtml() {
  if (!bugs) return '<p class="muted">Lade …</p>';
  const mail = bugs.mailEnabled ? `<p class="muted small">Neue Berichte werden zusätzlich per E-Mail verschickt (Empfänger: ${goSet('mail', 'Einstellungen → E-Mail')} → „Fehlerberichte an“, sonst alle Admins mit E-Mail-Adresse).</p>`
    : `<p class="small"><b>E-Mail ist nicht eingerichtet</b> – Berichte erscheinen nur hier. SMTP unter ${goSet('mail', 'Einstellungen → E-Mail')} eintragen.</p>`;
  // offene zuerst (neueste oben), erledigte gekürzt dahinter
  const sorted = [...bugs.list].sort((a, b) => (a.done - b.done) || b.ts - a.ts);
  const cap = capList('bugs', sorted, 12);
  return `${areaHead('bugs')}<div class="card"><h2 class="card-h">Fehlerberichte <button type="button" class="btn ghost small" data-a="bugReload">Aktualisieren</button></h2><div class="body">${mail}
    ${bugs.list.length ? `<table class="ad-cards bug-table"><thead><tr><th>Zeit</th><th>Art</th><th>Von</th><th>Beschreibung</th><th class="num">Fehler</th><th>Status</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
      ${cap.shown.map((b) => `<tr class="${b.done ? 'muted' : ''}"><td class="small" data-l="Zeit">${when(b.ts)}</td><td data-l="Art">${esc(b.kindLabel)}</td><td data-l="Von">${esc(b.player ?? '–')}</td><td class="ad-wide">${esc(b.text.slice(0, 120))}${b.text.length > 120 ? ' …' : ''}${b.screenshot ? ` ${icon('image', { label: 'mit Screenshot' })}` : ''}</td>
        <td class="num" data-l="Fehler">${int(b.errors)}</td><td data-l="Status">${b.done ? 'erledigt' : '<b>offen</b>'}${b.mailed ? ` · ${icon('mail', { label: 'per E-Mail gemeldet' })}` : ''}</td>
        <td><button type="button" class="btn small${b.done ? ' ghost' : ''}" data-a="bugShow" data-id="${esc(b.id)}">Ansehen</button></td></tr>`).join('')}</tbody></table>${cap.btn}` : '<p class="muted">Keine Fehlerberichte – sehr gut!</p>'}
  </div></div>`;
}
export async function showBug(id) {
  let r;
  try { r = await api(`/api/admin/bugs/${encodeURIComponent(id)}`); } catch (e) { toast(e.message, 'err'); return; }
  let img = '';
  if (r.screenshot) {
    try {
      const res = await fetch(`/api/admin/bugs/${encodeURIComponent(id)}/screenshot`, { headers: { authorization: `Bearer ${getToken()}` } });
      const blob = await res.blob();
      const url = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
      img = `<img class="bug-shot big" src="${esc(url)}" alt="Screenshot des Spielers">`;
    } catch { img = '<p class="muted">Screenshot konnte nicht geladen werden.</p>'; }
  }
  const t = (ts) => (ts ? new Date(ts).toLocaleString('de-DE') : '–');
  const { el, close } = openModal(`<h2>Fehlerbericht ${esc(r.id)} · ${esc(r.kindLabel)}</h2>
    <p class="muted small">${esc(r.player ? `${r.player.name} (${r.player.id})` : 'nicht angemeldet')} · ${t(r.ts)} · ${esc(r.version)} · ${r.mailed ? 'per E-Mail verschickt' : 'nicht gemailt'}</p>
    <h3 class="h4">Was ist passiert?</h3><p class="pre">${esc(r.text)}</p>
    ${r.expected ? `<h3 class="h4">Erwartet</h3><p class="pre">${esc(r.expected)}</p>` : ''}
    ${img}
    <details open><summary>Fehlermeldungen (${r.errors.length})</summary><pre class="bug-pre">${esc(r.errors.map((e) => `[${t(e.ts)}] ${e.msg}${e.src ? `  (${e.src})` : ''}`).join('\n') || 'keine')}</pre></details>
    <details><summary>Letzte Aktionen (${r.actions.length})</summary><pre class="bug-pre">${esc(r.actions.map((a) => `[${t(a.ts)}] ${a.ok ? '✓' : '✗'} ${a.what}${a.err ? ` → ${a.err}` : ''}`).join('\n') || 'keine')}</pre></details>
    <details><summary>Server-Protokoll (${r.server.length})</summary><pre class="bug-pre">${esc(r.server.map((l) => `[${t(l.ts)}] ${l.level}: ${l.text}`).join('\n') || 'keine')}</pre></details>
    <details><summary>Spielstand &amp; Technik</summary><pre class="bug-pre">${esc(Object.entries(r.context).map(([k, v]) => `${k}: ${v}`).join('\n'))}</pre></details>
    <div class="dlg-actions"><button type="button" class="btn sell" data-b="del">Löschen</button><button type="button" class="btn ghost" data-b="done">${r.done ? 'Wieder öffnen' : 'Als erledigt markieren'}</button></div>`, { label: 'Fehlerbericht', wide: true });
  el.querySelector('[data-b="done"]').addEventListener('click', async () => {
    try { await api(`/api/admin/bugs/${encodeURIComponent(id)}/done`, { method: 'POST', body: { done: !r.done } }); toast(r.done ? 'Gespeichert – wieder offen.' : 'Gespeichert – als erledigt markiert.', 'ok'); close(); loadBugs(); } catch (e) { toast(e.message, 'err'); }
  });
  el.querySelector('[data-b="del"]').addEventListener('click', async () => {
    if (!await ask({ title: 'Bericht löschen?', text: 'Bericht und Screenshot werden vom Server entfernt.', ok: 'Löschen', danger: true })) return;
    try { await api(`/api/admin/bugs/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('Fehlerbericht gelöscht.', 'ok'); close(); loadBugs(); } catch (e) { toast(e.message, 'err'); }
  });
}
