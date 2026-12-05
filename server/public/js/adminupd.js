// Admin-Menü (Team Betrieb 2): Update-Fenster – wartende Version, Plan, „Jetzt einspielen“, Zurücksetzen, Sicherungen
// vor Updates und Verlauf. Server: src/updgate.js (GET /api/admin/upd, POST …/now, …/rollback, …/cancel); das Skript
// auf dem Pi (scripts/auto-update.sh) fragt alle 5 Minuten nach und führt Anforderungen aus.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $$, int, when } from './util.js';
import { icon } from './icons.js';

let st = null, err = '', busy = false;
let rbData = false;   // Häkchen im Rückfrage-Dialog „Zurücksetzen“ (der Dialog ist nach dem Schließen schon entfernt)
document.addEventListener('change', (e) => { if (e.target?.id === 'updRbData') rbData = e.target.checked; });
const mb = (b) => (!Number.isFinite(b) ? '–' : b < 1e6 ? `${int(Math.round(b / 1e3))} KB` : `${int(Math.round(b / 1e6))} MB`);
const WHY = { sofort: 'sofort (Einstellung)', dringend: 'sofort – als dringend markiert', admin: 'sofort – „Jetzt einspielen“', fenster: 'jetzt – Update-Fenster', ruhig: 'jetzt – Börse zu, kein Battle' };
const EV = {
  pending: 'geladen', notice: 'Hinweis', force: 'Jetzt einspielen', backup: 'Sicherung', installed: 'eingespielt', rollback: 'zurückgesetzt',
  'rollback-req': 'Zurücksetzen', restored: 'Spielstand zurück', failed: 'fehlgeschlagen', cancel: 'zurückgenommen', info: 'Info',
};
const BAD = new Set(['rollback', 'restored', 'failed']);
// Uhrzeiten in der Zeitzone der Börse (wie das Update-Fenster), nicht in der des Browsers
const tzOpt = () => { try { Intl.DateTimeFormat('de-DE', { timeZone: st?.tz }); return st?.tz ? { timeZone: st.tz } : {}; } catch { return {}; } };
const hhmm = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', ...tzOpt() });
const ymd = (ts) => new Date(ts).toLocaleDateString('de-DE', { year: 'numeric', month: '2-digit', day: '2-digit', ...tzOpt() });
const dayTime = (ts) => {
  const d = ymd(ts), today = ymd(Date.now()), tomorrow = ymd(Date.now() + 86_400_000);
  return `${d === today ? 'heute' : d === tomorrow ? 'morgen' : new Date(ts).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', ...tzOpt() })} um ${hhmm(ts)} Uhr`;
};

export function updHtml() { return `<div class="upd-box" aria-live="polite">${body()}</div>`; }

function pendingHtml(s) {
  const p = s.pending;
  const ver = p ? esc(p.version ?? p.build ?? 'neu') : '';
  if (!p) {
    return `<div class="upd-state upd-ok">${icon('check-circle')}<div><b>Keine neue Version wartet.</b><span class="small muted">Es läuft ${esc(s.running.version)}${s.running.build !== 'dev' ? ` (${esc(s.running.build)})` : ''}.</span></div></div>`;
  }
  const plan = s.plan.at === null ? 'Kein Update-Fenster eingestellt – nur mit „Jetzt einspielen“ oder einer dringenden Version.'
    : s.plan.at <= Date.now() + 60_000 ? `Wird beim nächsten Lauf des Update-Skripts eingespielt (${esc(WHY[s.plan.why] ?? s.plan.why)}).`
      : `Nächste Gelegenheit: ${dayTime(s.plan.at)}${s.window.quiet ? ' – oder früher, sobald die Börse zu ist und kein Battle läuft' : ''}.`;
  return `<div class="upd-state upd-wait">${icon('timer')}<div><b>Neue Version ${ver} wartet auf das Update-Fenster.</b>
    ${p.urgentNow ? '<span class="badge-s short">dringend</span>' : ''}
    <span class="small">${plan}</span>
    <span class="small muted">Geladen ${when(p.since)} · es läuft ${esc(s.running.version)}${s.notice ? ` · Spieler sind informiert: Update um ${hhmm(s.notice.at)} Uhr` : ''}</span></div></div>`;
}

function body() {
  const dis = busy ? 'disabled aria-busy="true"' : '';
  const head = (s) => `<div class="admin-actions upd-acts">
    <button type="button" class="btn" data-a="updNow" ${dis} ${s?.pending ? '' : 'disabled'}>${icon('bolt')} Jetzt einspielen</button>
    ${s?.force || s?.rollback ? `<button type="button" class="btn ghost small" data-a="updCancel" ${dis}>Anforderung zurücknehmen</button>` : ''}
    <button type="button" class="btn ghost small" data-a="updStatus">Status neu laden</button>
    <span class="adm-end"><button type="button" class="btn ghost" data-a="updRollback" ${dis}>${icon('back')} Zurücksetzen …</button></span></div>`;
  if (err) return `${head(null)}<p class="err-line">${esc(err)}</p>`;
  if (!st) return `${head(null)}<p class="muted small">Status wird geladen …</p>`;
  const s = st, w = s.window;
  const poll = s.poll;
  const skript = !poll ? '<span class="down">hat sich noch nie gemeldet</span> – auf dem Pi einrichten, siehe docs/BETRIEB.md'
    : Date.now() - poll.at > 20 * 60_000 ? `<span class="gold-t">zuletzt ${when(poll.at)}</span> – läuft der Timer? (<code>systemctl list-timers wibosim-update.timer</code>)`
      : `zuletzt ${when(poll.at)}`;
  const req = s.force ? `<p class="small gold-t">„Jetzt einspielen“ angefordert von ${esc(s.force.by)} ${when(s.force.at)} – das Update-Skript erledigt es in höchstens 5 Minuten.</p>`
    : s.rollback ? `<p class="small gold-t">Zurücksetzen (${s.rollback.data ? 'Programm und Spielstand' : 'nur Programm'}) angefordert von ${esc(s.rollback.by)} ${when(s.rollback.at)} – das Update-Skript erledigt es in höchstens 5 Minuten.</p>` : '';
  return `${head(s)}${pendingHtml(s)}${req}
    <div class="kpis upd-kpis">
      <div><small>Update-Fenster</small><b>${w.from === w.to ? 'aus' : `${esc(w.from)}–${esc(w.to)} Uhr`}</b><small>${w.immediate ? '<span class="gold-t">„sofort einspielen“ ist an</span>' : w.quiet ? `oder Börse zu ohne Battle${s.quietNow ? ' (gerade der Fall)' : ''}` : 'nur im Fenster'}</small></div>
      <div><small>Dringende Versionen</small><b>${w.urgent ? 'sofort' : 'im Fenster'}</b><small>Feld <code>urgent: true</code> im Änderungsprotokoll</small></div>
      <div><small>Hinweis an Spieler</small><b>${w.noticeMin ? `${int(w.noticeMin)} min vorher` : 'aus'}</b><small>${int(s.online)} gerade online</small></div>
      <div><small>Update-Skript</small><b class="small">${poll ? (poll.ok ? 'darf einspielen' : 'wartet') : '–'}</b><small>${skript}</small></div>
    </div>
    <h4 class="h4 upd-h">Sicherungen vor Updates <span class="muted small">(die letzten ${int(w.keep)} bleiben)</span></h4>
    ${s.backups.length ? `<ul class="plain bk-list upd-bk">${s.backups.map((b) => `<li><span><b>${esc(b.name)}</b> <span class="muted small">${mb(b.size)} · ${when(b.ts)}</span></span></li>`).join('')}</ul>` : '<p class="muted small">Noch keine – sie entsteht unmittelbar vor dem nächsten Update.</p>'}
    ${s.log.length ? `<h4 class="h4 upd-h">Verlauf</h4><ol class="upd-log">${s.log.map((l) => `<li class="${BAD.has(l.event) ? 'upd-bad' : ''}"><span class="upd-ev">${esc(EV[l.event] ?? l.event)}</span><span class="upd-tx">${esc(l.text)}</span><span class="muted small upd-ts">${when(l.ts)}</span></li>`).join('')}</ol>` : ''}
    <p class="muted small">Neue Versionen werden alle 5 Minuten geholt, aber erst im Fenster eingespielt – unmittelbar davor entsteht eine Sicherung. Meldet sich die neue Version nicht binnen ${int(w.healthSec)} s gesund, geht es automatisch zurück; die Spielleitung bekommt eine Ausfall-Meldung. Einrichtung auf dem Pi: docs/BETRIEB.md.</p>`;
}

function paint() { for (const el of $$('.upd-box')) el.innerHTML = body(); }

export async function loadUpd() {
  try { st = await api('/api/admin/upd'); err = ''; } catch (e) { err = e.message; }
  paint();
}

/** Klick-Aktionen (data-a="upd…") */
export async function updAction(act) {
  if (act === 'updStatus') return loadUpd();
  if (busy) return;
  let path = null, body = {};
  if (act === 'updNow') {
    const v = st?.pending?.version ?? 'die neue Version';
    if (!(await ask({ title: `${v} jetzt einspielen?`, text: `Das Spiel startet beim nächsten Lauf des Update-Skripts (höchstens 5 Minuten) neu und ist etwa eine Minute nicht erreichbar. ${st?.online ? `Gerade sind ${st.online} Spieler online.` : ''} Vorher entsteht eine Sicherung.`, ok: 'Jetzt einspielen' }))) return;
    path = '/api/admin/upd/now';
  } else if (act === 'updRollback') {
    rbData = false;
    const ok = await ask({
      title: 'Auf die vorige Version zurücksetzen?',
      html: `<p>Das Update-Skript startet beim nächsten Lauf (höchstens 5 Minuten) die Version, die vor dem letzten Update lief. Die neuere wird danach nicht automatisch wieder eingespielt.</p>
        <p><b>Spielstand:</b> Normalerweise bleibt er. Nur wenn die neue Version Daten beschädigt hat, zusätzlich den Spielstand von unmittelbar vor dem Update zurückspielen – <span class="down">alles seitdem Gespielte geht dann verloren</span>.</p>
        <label class="check upd-rb-data"><input type="checkbox" id="updRbData"> Auch den Spielstand von vor dem Update zurückspielen</label>`,
      typed: 'ZURÜCK', ok: 'Zurücksetzen anfordern', danger: true,
    });
    if (!ok) return;
    path = '/api/admin/upd/rollback'; body = { confirm: 'ZURÜCK', data: rbData };
  } else if (act === 'updCancel') path = '/api/admin/upd/cancel';
  if (!path) return;
  busy = true; paint();
  try {
    st = await api(path, { method: 'POST', body });
    err = '';
    toast(act === 'updCancel' ? 'Anforderung zurückgenommen.' : 'Angefordert – das Update-Skript auf dem Pi erledigt es in höchstens 5 Minuten.', 'ok', { title: 'Update' });
  } catch (e) { toast(e.message, 'err'); }
  busy = false; paint();
}
