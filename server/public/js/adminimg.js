// Admin (Moderation & Aufsicht): eigene Bilder der Spieler – Warteschlange mit Vorschau, gemeldete Avatare,
// sichtbare und abgelehnte Bilder; Freigeben, Ablehnen mit Grund, Entfernen, Meldungen schließen, Upload-Sperre je
// Spieler. Jede Entscheidung landet im Audit-Log und als Hinweis beim Spieler (images.js am Server).
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, when } from './util.js';
import { icon } from './icons.js';
import { goSet } from './adminsettings.js';

const LISTS = [['pending', 'Warteschlange'], ['reported', 'Gemeldet'], ['ok', 'Sichtbar'], ['rejected', 'Abgelehnt']];
let list = 'pending';
let data = null;

export async function loadImagesAdmin() {
  try { data = await api(`/api/admin/images?list=${list}`); } catch (e) { data = { list: [], counts: {}, banned: [] }; toast(e.message, 'err'); }
  const box = $('#imgAdmin');
  if (box) box.innerHTML = bodyHtml();
}

function tileHtml(x) {
  const kind = x.kind === 'logo' ? 'Firmenlogo' : 'Avatar';
  const pic = x.file
    ? `<img class="aimg-pic ${x.kind === 'logo' ? 'sq' : 'round'}" src="/img/${esc(x.file)}" width="96" height="96" alt="${esc(kind)} von ${esc(x.owner)}" loading="lazy" decoding="async">`
    : '<span class="aimg-pic aimg-gone" aria-hidden="true">entfernt</span>';
  const btn = (op, label, cls = 'ghost') => `<button type="button" class="btn ${cls} small" data-ai="${op}" data-id="${Math.trunc(Number(x.id)) || 0}">${label}</button>`;
  const ops = x.status === 'pending' ? `${btn('approve', 'Freigeben', 'buy')}${btn('reject', 'Ablehnen …', 'sell')}`
    : x.status === 'ok' ? `${btn('remove', 'Entfernen …', 'sell')}${x.reports.length ? btn('dismiss', 'Meldungen unbedenklich') : ''}` : '';
  return `<div class="adm-tile aimg">
    <div class="aimg-head">${pic}<div><h4>${esc(kind)}</h4><p class="small"><b>${esc(x.owner)}</b>${x.ownerBanned ? ' <span class="badge-s">gesperrt</span>' : ''}</p>
      ${x.firm ? `<p class="small muted">${esc(x.firm.name)} (${esc(x.firm.symbol)})</p>` : ''}
      <p class="small muted">${when(x.created)} · ${int(x.size / 1024)} KB · ${esc(x.mime.replace('image/', '').toUpperCase())}</p></div></div>
    ${x.reports.length ? `<ul class="plain small aimg-rep">${x.reports.map((r) => `<li>${icon('flag', { size: 13 })} ${esc(r.by)} · ${when(r.ts)}${r.reason ? ` – ${esc(r.reason)}` : ''}</li>`).join('')}</ul>` : ''}
    ${x.status === 'rejected' ? `<p class="small">Grund: ${esc(x.reason ?? '–')}${x.reviewedBy ? ` <span class="muted">(${esc(x.reviewedBy)}, ${when(x.reviewed)})</span>` : ''}</p>` : ''}
    ${x.status === 'ok' && x.reviewedBy ? `<p class="small muted">freigegeben von ${esc(x.reviewedBy)}</p>` : ''}
    <div class="btn-row">${ops}<button type="button" class="btn ghost small" data-ai="${x.ownerBanned ? 'unban' : 'ban'}" data-name="${esc(x.owner)}">${x.ownerBanned ? 'Sperre aufheben' : 'Upload sperren'}</button></div>
  </div>`;
}

function bodyHtml() {
  if (!data) return '<p class="muted">Lade …</p>';
  const c = data.counts ?? {};
  const tabs = `<div class="seg aimg-tabs" role="tablist" aria-label="Bilder-Listen">${LISTS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === list}" class="${k === list ? 'on' : ''}" data-ai="list" data-list="${k}">${esc(l)}${c[k] ? ` <span class="badge-s">${int(c[k])}</span>` : ''}</button>`).join('')}</div>`;
  const empty = { pending: 'Keine Bilder warten auf Freigabe.', reported: 'Keine offenen Meldungen.', ok: 'Noch keine eigenen Bilder sichtbar.', rejected: 'Keine abgelehnten Bilder (sie werden nach 30 Tagen gelöscht).' }[list];
  return `${tabs}
    ${data.list.length ? `<div class="adm-tiles aimg-grid">${data.list.map(tileHtml).join('')}</div>` : `<p class="muted pad">${esc(empty)}</p>`}
    <div class="aimg-ban"><form class="inline-form" id="aimgBanForm"><label class="sr" for="aimgBanName">Spieler sperren</label><input id="aimgBanName" placeholder="Spielername" autocomplete="off" minlength="2" maxlength="20" required><button type="submit" class="btn ghost small">Upload sperren</button></form>
      ${data.banned?.length ? `<p class="small">Gesperrt: ${data.banned.map((n) => `${esc(n)} <button type="button" class="link-btn" data-ai="unban" data-name="${esc(n)}">aufheben</button>`).join(' · ')}</p>` : '<p class="muted small">Niemand ist für Bilder gesperrt.</p>'}</div>
    <p class="muted small">Firmenlogos sind erst nach Freigabe sichtbar, Avatare sofort (umstellbar unter ${goSet('safety', 'Einstellungen → Aufsicht & Sicherheit → Eigene Bilder')}). Bilder prüfen auf: echte Marken oder Logos, erkennbare echte Personen, Anstößiges, Werbung, Text mit Beleidigungen.</p>`;
}

/** Karte für „Moderation & Aufsicht“ */
export function imagesAdminCard() {
  setTimeout(loadImagesAdmin, 0);
  return `<div class="card"><h2 class="card-h">Bilder <button type="button" class="btn ghost small" data-ai="reload">Neu laden</button></h2><div class="body" id="imgAdmin">${bodyHtml()}</div></div>`;
}

async function op(a) {
  const k = a.dataset.ai;
  try {
    if (k === 'reload') { await loadImagesAdmin(); return; }
    if (k === 'list') { list = a.dataset.list; data = null; $('#imgAdmin').innerHTML = bodyHtml(); await loadImagesAdmin(); return; }
    if (k === 'ban' || k === 'unban') {
      const ban = k === 'ban';
      if (!(await ask({ title: ban ? `Bilder-Upload für ${a.dataset.name} sperren?` : `Sperre für ${a.dataset.name} aufheben?`, text: ban ? 'Vorhandene Bilder bleiben, bis du sie einzeln entfernst. Der Spieler wird benachrichtigt.' : 'Der Spieler kann wieder Bilder hochladen.', ok: ban ? 'Sperren' : 'Aufheben', danger: ban }))) return;
      await api('/api/admin/images-ban', { method: 'POST', body: { name: a.dataset.name, ban } });
      toast(ban ? 'Upload gesperrt.' : 'Sperre aufgehoben.', 'ok');
    } else {
      let reason = '';
      if (k === 'reject' || k === 'remove') {
        reason = await ask({ title: k === 'reject' ? 'Bild ablehnen' : 'Bild entfernen', text: 'Der Spieler sieht den Grund in seinem Posteingang.', input: { label: 'Grund (z. B. echte Marke, erkennbare Person, anstößig)' }, ok: k === 'reject' ? 'Ablehnen' : 'Entfernen', danger: true });
        if (reason === null) return;
        if (!reason.trim()) { toast('Bitte einen Grund angeben.', 'err'); return; }
      }
      await api(`/api/admin/images/${encodeURIComponent(a.dataset.id)}`, { method: 'POST', body: { op: k, reason } });
      toast({ approve: 'Freigegeben.', reject: 'Abgelehnt.', remove: 'Entfernt.', dismiss: 'Meldungen geschlossen.' }[k] ?? 'Gespeichert.', 'ok');
    }
    await loadImagesAdmin();
  } catch (e) { toast(e.message, 'err'); }
}

/** Einmal beim Start des Admin-Bereichs */
export function initImagesAdmin() {
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-ai]'); if (a) { e.preventDefault(); op(a); } });
  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'aimgBanForm') return;
    e.preventDefault();
    const name = $('#aimgBanName').value.trim();
    if (!name) return;
    try { await api('/api/admin/images-ban', { method: 'POST', body: { name, ban: true } }); toast(`Bilder-Upload für ${name} gesperrt.`, 'ok'); await loadImagesAdmin(); } catch (err) { toast(err.message, 'err'); }
  });
}
