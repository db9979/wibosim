// Admin: Sonderereignisse planen (specialevents.js) – Saisonfinale-Woche starten/beenden, Wochenend-Sonderturnier
// sofort anlegen, Sonderturniere mit Ankündigungszeitpunkt im Voraus planen und geplante wieder streichen.
// Eigene Knöpfe über data-evt (nicht data-a), damit die übrige Admin-Steuerung unberührt bleibt.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, when } from './util.js';

let data = null;
const STATUS = { planned: 'geplant', created: 'angekündigt', cancelled: 'gestrichen' };
const durLabel = (m) => (m >= 1440 ? `${num(m / 1440, m % 1440 ? 1 : 0)} Tag(e)` : m >= 60 ? `${num(m / 60, m % 60 ? 1 : 0)} Std.` : `${m} Min.`);
const localInput = (ts) => new Date(ts - new Date(ts).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export const evtAdminCard = '<div class="card"><h2 class="card-h">Sonderereignisse <span class="muted small">Sonderturniere und Saisonfinale-Woche</span></h2><div class="body" id="evtAdmin"><p class="muted">Lade …</p></div></div>';

export async function loadEvtAdmin() {
  try { data = await api('/api/admin/evt'); } catch (e) { toast(e.message, 'err'); return; }
  const el = $('#evtAdmin');
  if (el) el.innerHTML = html();
}

async function run(value, okMsg) {
  try {
    await api('/api/admin/action', { method: 'POST', body: { action: 'evt', value } });
    toast(okMsg, 'ok');
    await loadEvtAdmin();
  } catch (e) { toast(e.message, 'err'); }
}

function html() {
  const d = data;
  const types = Object.entries(d.types ?? {});
  const f = d.finale;
  const finale = d.finaleActive
    ? `<p><b>Läuft</b> seit ${esc(when(f.startedAt))}, Ende ${esc(when(f.endsAt))} · ${int(f.count)} Teilnehmer${f.rows?.[0]?.rank ? ` · vorn: ${esc(f.rows[0].name)}` : ''}</p>
       <button type="button" class="btn sell small" data-evt="finaleStop">Finalwoche ohne Wertung beenden</button>`
    : `<p>${d.finaleStartAt ? `Beginnt automatisch ${esc(when(d.finaleStartAt))}` : 'Automatischer Start ist aus (Einstellung „Saisonfinale-Woche“ = 0).'}${f?.endedAt ? ` · zuletzt beendet ${esc(when(f.endedAt))}` : ''}</p>
       <button type="button" class="btn ghost small" data-evt="finaleStart">Finalwoche jetzt starten</button>`;
  const wk = d.weekend
    ? `<p>Nächstes: <b>${esc(d.weekend.title)}</b> (${esc(d.weekend.modeName)})${d.weekend.at ? ` · Ankündigung ${esc(when(d.weekend.at))}` : ''}</p>`
    : '<p class="muted">Automatische Wochenend-Sonderturniere sind aus.</p>';
  const plan = (d.plan ?? []).length ? `<table><thead><tr><th>Sonderturnier</th><th>Ankündigung</th><th>Status</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>
    ${d.plan.map((x) => `<tr><td><b>${esc(x.name)}</b><small class="block muted">${esc(d.types?.[x.type]?.modeName ?? x.type)} · ${int(x.size)} Spieler · Runden ${esc(durLabel(x.durationMin))} · Anmeldung bis ${esc(when(x.signupEndsAt))}</small></td>
      <td>${esc(when(x.announceAt))}</td><td>${esc(STATUS[x.status] ?? x.status)}${x.reason ? `<small class="block muted">${esc(x.reason)}</small>` : ''}</td>
      <td>${x.status === 'planned' ? `<button type="button" class="btn sell small" data-evt="unplan" data-id="${esc(x.id)}" data-name="${esc(x.name)}">Streichen</button>` : ''}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">Noch nichts geplant.</p>';
  const now = Date.now();
  return `<div class="grid2">
    <div>
      <h3 class="h4">Saisonfinale-Woche</h3>${finale}
      <h3 class="h4">Wochenende</h3>${wk}
      <div class="row-actions"><select id="evtNowType" aria-label="Art für das sofortige Sonderturnier"><option value="">nächste Art im Wechsel</option>${types.map(([k, t]) => `<option value="${esc(k)}">${esc(t.modeName)}</option>`).join('')}</select>
        <button type="button" class="btn ghost small" data-evt="weekendNow">Sonderturnier jetzt ankündigen</button></div>
      <h3 class="h4">Plan</h3>${plan}
    </div>
    <form id="evtForm">
      <h3 class="h4">Sonderturnier planen</h3>
      <div class="field"><label for="evType">Art</label><select id="evType">${types.map(([k, t]) => `<option value="${esc(k)}" title="${esc(t.desc)}">${esc(t.modeName)} – ${esc(t.title)}</option>`).join('')}</select>
        <small class="muted block">${types.map(([, t]) => `<b>${esc(t.modeName)}</b>: ${esc(t.desc)}`).join(' · ')}</small></div>
      <div class="field"><label for="evName">Name (optional)</label><input id="evName" maxlength="40" placeholder="z. B. Herbst-Nebenwerte-Pokal"></div>
      <div class="field"><label for="evSize">Teilnehmer</label><select id="evSize">${(d.sizes ?? [4, 8, 16]).map((n) => `<option value="${n}" ${n === 8 ? 'selected' : ''}>${n} Spieler</option>`).join('')}</select></div>
      <div class="field"><label for="evDur">Rundendauer</label><select id="evDur">${(d.durations ?? []).map((m, i) => `<option value="${m}" ${i === 1 ? 'selected' : ''}>${esc(durLabel(m))}</option>`).join('')}</select></div>
      <div class="field"><label for="evAnn">Ankündigung</label><input id="evAnn" type="datetime-local" value="${localInput(now)}"></div>
      <div class="field"><label for="evEnd">Anmeldeschluss</label><input id="evEnd" type="datetime-local" value="${localInput(now + 24 * 3_600_000)}"></div>
      <label class="check"><input type="checkbox" id="evRepl" checked> ersetzt das automatische Sonderturnier dieses Wochenendes</label>
      <button type="submit" class="btn">Planen</button>
      <p class="muted small">Zur Ankündigung erscheint das Turnier unter „Battles“ mit Anmeldung, alle Spieler sehen einen Hinweis. Die Zeitung berichtet über laufende und entschiedene Sonderturniere.</p>
    </form></div>`;
}

export function initEvtAdmin() {
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-evt]');
    if (!b) return;
    const op = b.dataset.evt;
    if (op === 'finaleStart') {
      if (await ask({ title: 'Saisonfinale-Woche jetzt starten?', text: 'Die Ausgangswerte aller Depots werden jetzt festgehalten, alle Spieler bekommen eine Ankündigung. Die Wertung endet mit der Saison.', ok: 'Starten' })) run({ op }, 'Saisonfinale-Woche gestartet.');
    } else if (op === 'finaleStop') {
      if (await ask({ title: 'Finalwoche beenden?', text: 'Die Finalwoche endet ohne Wertung und startet in dieser Saison nicht neu.', ok: 'Beenden', danger: true })) run({ op }, 'Finalwoche beendet.');
    } else if (op === 'weekendNow') run({ op, type: $('#evtNowType')?.value || undefined }, 'Sonderturnier angekündigt.');
    else if (op === 'unplan') {
      if (await ask({ title: `„${b.dataset.name}“ streichen?`, text: 'Das geplante Sonderturnier wird nicht angekündigt.', ok: 'Streichen' })) run({ op, id: b.dataset.id }, 'Gestrichen.');
    }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'evtForm') return;
    e.preventDefault();
    const announceAt = new Date($('#evAnn').value).getTime();
    const signupEndsAt = new Date($('#evEnd').value).getTime();
    if (!Number.isFinite(announceAt) || !Number.isFinite(signupEndsAt)) { toast('Bitte Ankündigung und Anmeldeschluss wählen', 'err'); return; }
    run({ op: 'plan', type: $('#evType').value, name: $('#evName').value.trim(), size: Number($('#evSize').value), durationMin: Number($('#evDur').value), announceAt: Math.max(announceAt, Date.now()), signupEndsAt, replaceWeekend: $('#evRepl').checked }, 'Sonderturnier geplant.');
  });
}
