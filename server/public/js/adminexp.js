// Admin (Moderation): Leserbriefe an die Börsenzeitung prüfen (letters.js) – für die nächste Ausgabe freigeben oder
// verwerfen, auf Wunsch eine Vorauswahl vorschlagen lassen (Sprachmodell, sonst Regeln; nur ein Vorschlag).
// Eigene Knöpfe über data-ltr (nicht data-a), damit die übrige Admin-Steuerung unberührt bleibt.
import { api } from './net.js';
import { toast } from './ui.js';
import { esc, $, int, when } from './util.js';

let data = null;
let busy = false;
const STATUS = { new: 'offen', ok: 'freigegeben', no: 'verworfen', printed: 'erschienen' };
const kiTag = (by) => (by === 'ki' ? '<abbr class="pr-ki" title="Vorschlag eines Sprachmodells – entscheiden muss die Spielleitung">KI</abbr>' : '');

export const lettersAdminCard = '<div class="card"><h2 class="card-h">Leserbriefe <span class="muted small">Die Schlussglocke</span></h2><div class="body" id="ltrAdmin"><p class="muted">Lade …</p></div></div>';

export async function loadLettersAdmin() {
  try { data = await api('/api/admin/letters'); } catch (e) { toast(e.message, 'err'); return; }
  paint();
}

function paint() {
  const el = $('#ltrAdmin');
  if (el && data) el.innerHTML = html();
}

function row(l, open) {
  return `<li class="ltr${l.sugg ? ' sugg' : ''}">
    <p class="small"><b>${esc(l.name)}</b> · ${esc(when(l.ts))}${l.refNr ? ` · zu Nr. ${int(l.refNr)}` : ''}${open ? '' : ` · <span class="${l.status === 'no' ? 'down' : 'up'}">${esc(STATUS[l.status] ?? l.status)}</span>${l.decidedBy ? ` (${esc(l.decidedBy)})` : ''}`}</p>
    <blockquote class="ltr-text">${esc(l.text)}</blockquote>
    ${l.sugg ? `<p class="ltr-sugg small">Vorschlag: ${esc(l.sugg.why)} ${kiTag(l.sugg.by)}</p>` : ''}
    <div class="btn-row">${open
      ? `<button type="button" class="btn small" data-ltr="ok" data-id="${esc(l.id)}">Für die nächste Ausgabe freigeben</button><button type="button" class="btn sell small" data-ltr="no" data-id="${esc(l.id)}">Verwerfen</button>`
      : l.status !== 'printed' ? `<button type="button" class="btn ghost small" data-ltr="new" data-id="${esc(l.id)}">Zurück in die Prüfung</button>` : ''}</div></li>`;
}

function html() {
  const d = data;
  const head = `<p class="small">${d.enabled ? `Freigegebene Briefe erscheinen in der nächsten Ausgabe (höchstens ${int(d.perIssue)} je Ausgabe) unter „Leserbriefe“ mit Spielernamen. Zurzeit freigegeben: <b>${int(d.approved)}</b>.` : '<b>Leserbriefe sind abgeschaltet</b> (Einstellungen → Spieler & Saison).'}</p>
    <div class="btn-row"><button type="button" class="btn ghost small" data-ltr="suggest"${d.open.length && !busy ? '' : ' disabled'}>${busy ? 'Vorschlag wird erstellt …' : 'Vorauswahl vorschlagen'}</button><button type="button" class="btn ghost small" data-ltr="reload">Neu laden</button>
      <span class="muted small">${d.llm ? 'Vorschlag vom Sprachmodell (Rückweg: Regeln)' : 'Vorschlag nach Regeln (kein Sprachmodell eingerichtet)'} – entschieden wird nur hier.</span></div>`;
  return `${head}
    ${d.open.length ? `<ul class="plain ltr-list">${d.open.map((l) => row(l, true)).join('')}</ul>` : '<p class="muted pad">Keine offenen Leserbriefe.</p>'}
    ${d.done.length ? `<details class="ltr-done"><summary>Zuletzt entschieden (${int(d.done.length)})</summary><ul class="plain ltr-list">${d.done.map((l) => row(l, false)).join('')}</ul></details>` : ''}`;
}

export function initLettersAdmin() {
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ltr]');
    if (!b) return;
    const op = b.dataset.ltr;
    if (op === 'reload') { loadLettersAdmin(); return; }
    if (op === 'suggest') {
      if (busy) return;
      busy = true; paint();
      try { data = await api('/api/admin/letters/suggest', { method: 'POST', body: {} }); toast(data.suggestedBy === 'ki' ? 'Vorauswahl vom Sprachmodell – bitte selbst entscheiden.' : 'Vorauswahl nach Regeln – bitte selbst entscheiden.', 'ok'); }
      catch (err) { toast(err.message, 'err'); }
      finally { busy = false; paint(); }
      return;
    }
    try {
      data = await api(`/api/admin/letters/${encodeURIComponent(b.dataset.id)}`, { method: 'POST', body: { action: op } });
      toast(op === 'ok' ? 'Freigegeben – erscheint in der nächsten Ausgabe.' : op === 'no' ? 'Verworfen.' : 'Zurück in der Prüfung.', 'ok');
      paint();
    } catch (err) { toast(err.message, 'err'); }
  });
}
