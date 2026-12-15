// Admin (Protokoll & Betrieb → Betrieb): gekoppelte E-Ink-Infomonitore – Liste mit Spieler, zuletzt gesehen, Akku,
// Firmware und Abrufen; Sperren, Entsperren, Abmelden; ab 1.4.0 Update erzwingen (ohne Update-Fenster, nie während der
// Bedienung). Kennzahlen ohne Personenbezug (eink/devices.js → diag()). Ab 1.4.4: Weckgrund je Gerät (24 h) mit Warnung
// „wacht am Akku nicht von selbst auf“ und Grund des letzten misslungenen Updates.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, when } from './util.js';

let data = null;

export async function loadEinkAdmin() {
  try { data = await api('/api/admin/eink'); } catch (e) { data = { devices: [], diag: {}, firmware: null, pending: 0 }; toast(e.message, 'err'); }
  const box = $('#einkAdmin');
  if (box) box.innerHTML = bodyHtml();
}

function bodyHtml() {
  if (!data) return '<p class="muted">Lade …</p>';
  const d = data.diag ?? {};
  const fw = data.firmware;
  const head = `<p class="small">${int(d.devices ?? 0)} ${d.devices === 1 ? 'Gerät' : 'Geräte'} bei ${int(d.players ?? 0)} ${d.players === 1 ? 'Spieler' : 'Spielern'} · ${int(d.active24h ?? 0)} in den letzten 24 Stunden aktiv · ${int(data.pending ?? 0)} offene Kopplungen ·
    ${int(d.frames ?? 0)} Bilder, ${int(d.notModified ?? 0)}× unverändert (304), ${int(d.errors ?? 0)} Fehler seit dem Start${d.renderMsAvg ? ` · Ø ${int(d.renderMsAvg)} ms je Bild` : ''}${d.prefetches ? ` · ${int(d.prefetches)} Seiten für den Zwischenspeicher, ${int(d.prerenders ?? 0)} vorausgerendert` : ''}</p>
    ${d.wecken ? `<p class="small muted">Aufgewacht (24 h, alle Geräte): ${int(d.wecken.zeitgeber24h)}× Zeitgeber, ${int(d.wecken.knopf24h)}× Knopf, ${int(d.wecken.kaltstart24h)}× Kaltstart, ${int(d.wecken.neustart24h)}× Neustart${d.wecken.wachtNichtVonSelbst ? ` · <b>${int(d.wecken.wachtNichtVonSelbst)}</b> ${d.wecken.wachtNichtVonSelbst === 1 ? 'Gerät wacht' : 'Geräte wachen'} am Akku nicht von selbst auf` : ''}</p>` : ''}
    ${renderPagesHtml(d.renderPages)}
    <p class="small muted">Firmware auf dem Server: ${fw ? `<b>${esc(fw.version)}</b>${fw.ota ? '' : ' (ohne OTA-Abbild)'}` : 'keine (siehe docs/INFOMONITOR.md, „Firmware auf den Server“)'}</p>`;
  if (!data.devices.length) return `${head}<p class="muted pad">Noch keine Geräte gekoppelt.</p>`;
  return `${head}<div class="scroll-x"><table><thead><tr><th>Spieler</th><th>Gerät</th><th>Zuletzt</th><th class="num">Akku</th><th>Firmware</th><th>Aufgewacht (24 h)</th><th class="num">Abrufe</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
    ${data.devices.map((x) => `<tr><td>${esc(x.player)}</td><td>${esc(x.name)}${x.blocked ? ' <span class="badge-s">gesperrt</span>' : ''}</td><td>${x.lastSeen ? when(x.lastSeen) : '–'}</td>
      <td class="num">${Number.isFinite(x.battery) ? `${int(x.battery)} %${x.forecast?.days ? ` <small class="muted block">${esc(x.forecast.text)}</small>` : ''}${x.stretch > 1 ? ' <small class="block">Takt gestreckt</small>' : ''}${x.cold ? ` <small class="muted block">${esc(String(x.cold.c).replace('.', ','))} °C${x.cold.level ? ` · ${x.cold.level > 1 ? 'Frost' : 'kalt'}` : ''}</small>` : ''}` : '–'}</td><td>${esc(x.fw ?? '–')}${x.otaForced ? ' <span class="badge-s">Update erzwungen</span>' : ''}${x.otaErr ? ` <small class="down block">Update ${esc(x.otaErr.v ?? '')} ${x.otaErr.of === 8 ? 'verschoben' : 'fehlgeschlagen'}: ${esc(x.otaErr.why)}</small>` : ''}</td><td>${wakeCell(x.wake)}</td><td class="num">${int(x.fetches)}${x.errors ? ` <span class="down small">(${int(x.errors)} Fehler)</span>` : ''}</td>
      <td class="row-actions">${fw?.ota && (x.otaForced || x.fw !== fw.version) ? `<button type="button" class="btn ghost small" data-ea="${x.otaForced ? 'unforce' : 'force'}" data-id="${esc(x.id)}" data-name="${esc(x.name)}">${x.otaForced ? 'Update-Fenster beachten' : 'Update erzwingen'}</button>` : ''}
      <button type="button" class="btn ghost small" data-ea="${x.blocked ? 'unblock' : 'block'}" data-id="${esc(x.id)}" data-name="${esc(x.name)}">${x.blocked ? 'Entsperren' : 'Sperren'}</button>
      <button type="button" class="btn sell small" data-ea="revoke" data-id="${esc(x.id)}" data-name="${esc(x.name)}" data-player="${esc(x.player)}">Abmelden …</button></td></tr>`).join('')}
  </tbody></table></div>`;
}

/** Weckgrund kompakt (ab Firmware 1.3.1): Zeitgeber · Knopf · Kaltstart (· Neustart), letzter Grund, Warnung */
function wakeCell(w) {
  if (!w) return '<span class="muted">–</span>';
  const h = w.h24;
  return `<span class="num" title="Zeitgeber · Knopf · Kaltstart${h.r ? ' · Neustart' : ''}">${int(h.t)} Z · ${int(h.b)} K · ${int(h.k)} S${h.r ? ` · ${int(h.r)} N` : ''}</span>
    <small class="muted block">zuletzt ${esc(w.last.text)}${w.last.rrText && w.last.w !== 't' && w.last.w !== 'b' ? ` (${esc(w.last.rrText)})` : ''} · ${w.charging ? 'Netzteil' : 'Akku'}</small>${w.warn ? ' <span class="badge-s">wacht am Akku nicht von selbst auf</span>' : ''}`;
}

/** Renderzeit je Seite (Ø und höchstens, ms) */
function renderPagesHtml(rp) {
  const e = Object.entries(rp ?? {});
  if (!e.length) return '';
  return `<p class="small muted">Renderzeit je Seite: ${e.map(([id, r]) => `${esc(id)} Ø ${int(r.avgMs)} ms (höchstens ${int(r.maxMs)}, ${int(r.n)}×)`).join(' · ')}</p>`;
}

/** Karte für „Protokoll & Betrieb“ → Betrieb */
export function einkAdminCard() {
  setTimeout(loadEinkAdmin, 0);
  return `<div class="card"><h2 class="card-h">Infomonitore (E-Ink) <button type="button" class="btn ghost small" data-ea="reload">Neu laden</button></h2><div class="body" id="einkAdmin">${bodyHtml()}</div></div>`;
}

export function initEinkAdmin() {
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ea]');
    if (!b) return;
    e.preventDefault();
    const op = b.dataset.ea;
    if (op === 'reload') { await loadEinkAdmin(); return; }
    if (op === 'force' && !await ask({ title: `Update für „${b.dataset.name}“ erzwingen?`, text: 'Das Gerät installiert die Firmware des Servers beim nächsten planmäßigen Abruf, auch außerhalb seines Update-Fensters – nie während jemand es bedient (5 Minuten ohne Tastendruck). Der Rückfall auf die vorige Firmware bleibt.', ok: 'Erzwingen' })) return;
    if (op === 'revoke' && !await ask({ title: `Gerät „${b.dataset.name}“ von ${b.dataset.player} abmelden?`, text: 'Der Lese-Schlüssel wird ungültig; der Spieler muss das Gerät neu koppeln.', ok: 'Abmelden', danger: true })) return;
    try {
      data = await api(`/api/admin/eink/${encodeURIComponent(b.dataset.id)}`, { method: 'POST', body: { op } });
      const box = $('#einkAdmin');
      if (box) box.innerHTML = bodyHtml();
      toast(op === 'revoke' ? 'Gerät abgemeldet.' : op === 'block' ? 'Gerät gesperrt.' : op === 'force' ? 'Update erzwungen – kommt beim nächsten planmäßigen Abruf.' : op === 'unforce' ? 'Update-Fenster gilt wieder.' : 'Gerät entsperrt.', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });
}
