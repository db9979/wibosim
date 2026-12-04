// KI-Agenten (MCP) im Dialog „Profil & Einstellungen“: Zugangsschlüssel erzeugen (Name, Umfang), einmalig anzeigen,
// kopieren, widerrufen; fertiger Einrichtungsbefehl für Claude Code und ein allgemeiner Konfigurationsschnipsel.
// Der Klartext eines Schlüssels steht nur direkt nach dem Erzeugen im Speicher dieses Dialogs – der Server kennt nur den Hash.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, dateY, ago } from './util.js';
import { icon } from './icons.js';
import { copyText } from './invite.js';

const PLACEHOLDER = '<DEIN-SCHLÜSSEL>';
const endpoint = () => `${location.origin}/mcp`;
const cliCmd = (key) => `claude mcp add --transport http --scope user wibosim ${endpoint()} --header "Authorization: Bearer ${key || PLACEHOLDER}"`;
const jsonCfg = (key) => JSON.stringify({ mcpServers: { wibosim: { type: 'http', url: endpoint(), headers: { Authorization: `Bearer ${key || PLACEHOLDER}` } } } }, null, 2);

/** Platzhalter im Profil-Dialog; der Inhalt wird nachgeladen (bindAgentKeys) */
export function agentKeysFieldsetHtml() {
  return `<fieldset class="agent-fs" id="agentFs"><legend>${icon('chip')} KI-Agenten (MCP)</legend><div id="agentBody"><p class="muted small">Lade …</p></div></fieldset>`;
}

/** @param {HTMLElement} root Dialog */
export function bindAgentKeys(root) {
  const box = $('#agentBody', root);
  if (!box) return;
  let st = null;       // Antwort von /api/keys
  let fresh = null;    // {key, view} direkt nach dem Erzeugen (nur in diesem Dialog)
  const render = () => {
    if (!st) return;
    if (!st.enabled) { box.innerHTML = `<p class="muted small">${icon('lock')} Die Spielleitung hat die MCP-Schnittstelle auf diesem Server abgeschaltet.</p>${st.keys.length ? listHtml() : ''}`; return; }
    const full = st.keys.length >= st.max;
    box.innerHTML = `<p class="muted small">Mit einem Zugangsschlüssel kann ein KI-Agent (z. B. Claude Code) über das Model Context Protocol für dich Kurse, Depot und Nachrichten lesen – mit „Lesen + Handeln“ auch Orders platzieren. Es gelten dieselben Regeln wie im Spiel, höchstens ${int(st.limits.callsPerMin)} Aufrufe und ${int(st.limits.ordersPerMin)} Orders pro Minute. Wer per Agent handelt, trägt in der Rangliste das Kennzeichen „Agent“.</p>
      ${fresh ? freshHtml() : ''}
      ${listHtml()}
      ${full ? `<p class="muted small">Höchstens ${int(st.max)} Schlüssel – zum Erzeugen erst einen widerrufen.</p>` : `<div class="agent-new">
        <div class="field"><label for="akName">Name des Schlüssels</label><input id="akName" maxlength="40" placeholder="z. B. Claude Code am Laptop" autocomplete="off"></div>
        <div class="field"><label for="akScope">Umfang</label><select id="akScope"><option value="read">Nur lesen</option><option value="trade" ${st.trade ? '' : 'disabled'}>Lesen + Handeln${st.trade ? '' : ' (abgeschaltet)'}</option></select></div>
        <button type="button" class="btn small" data-ak="create">${icon('key')} Schlüssel erzeugen</button></div>`}
      <details class="agent-setup" ${fresh ? 'open' : ''}><summary>Einrichtung in Claude Code</summary>
        <p class="muted small">Im Terminal ausführen${fresh ? ' (dein neuer Schlüssel ist schon eingesetzt)' : ` und ${esc(PLACEHOLDER)} durch deinen Schlüssel ersetzen`}:</p>
        <div class="copy-row"><code class="copy-code" id="akCmd">${esc(cliCmd(fresh?.key))}</code><button type="button" class="btn ghost small" data-ak="copyCmd">${icon('link')} Kopieren</button></div>
        <p class="muted small">Andere MCP-Clients (Streamable HTTP):</p>
        <div class="copy-row"><pre class="copy-code" id="akJson">${esc(jsonCfg(fresh?.key))}</pre><button type="button" class="btn ghost small" data-ak="copyJson">${icon('link')} Kopieren</button></div>
      </details>`;
  };
  const listHtml = () => (st.keys.length ? `<ul class="agent-keys">${st.keys.map((k) => `<li>
      <span class="ak-main"><b>${esc(k.name)}</b> <span class="badge-s ${k.scope === 'trade' ? 'halt' : ''}">${esc(k.scopeLabel)}</span>
        <small class="muted block"><code>${esc(k.prefix)}…</code> · erstellt ${dateY(k.created)} · ${k.lastUsed ? `zuletzt benutzt ${ago(k.lastUsed)}` : 'noch nicht benutzt'}${k.calls ? ` · ${int(k.calls)} Aufrufe` : ''}${k.orders ? ` · ${int(k.orders)} Orders` : ''}</small></span>
      <button type="button" class="btn sell small" data-ak="revoke" data-id="${esc(k.id)}" data-name="${esc(k.name)}">Widerrufen</button></li>`).join('')}</ul>` : '<p class="muted small">Noch keine Schlüssel.</p>');
  const freshHtml = () => `<div class="agent-fresh" role="status"><p class="small">${icon('warn')} <b>Dein neuer Schlüssel „${esc(fresh.view.name)}“</b> – er wird nur jetzt angezeigt. Bitte sicher aufbewahren, nicht weitergeben.</p>
      <div class="copy-row"><code class="copy-code key" id="akKey">${esc(fresh.key)}</code><button type="button" class="btn small" data-ak="copyKey">${icon('link')} Schlüssel kopieren</button></div></div>`;
  const load = async () => {
    try { st = await api('/api/keys', { feedback: false }); render(); } catch (e) { box.innerHTML = `<p class="err-line">${esc(e.message)}</p>`; }
  };
  const copy = async (text, what) => { const ok = await copyText(text); toast(ok ? `${what} kopiert.` : 'Kopieren nicht möglich – bitte markieren und von Hand kopieren.', ok ? 'ok' : 'warn'); };
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'akName') { e.preventDefault(); box.querySelector('[data-ak="create"]')?.click(); } });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ak]');
    if (!b) return;
    const a = b.dataset.ak;
    if (a === 'create') {
      const name = $('#akName', box).value.trim();
      if (name.length < 2) { toast('Bitte dem Schlüssel einen Namen geben (mindestens 2 Zeichen).', 'warn'); $('#akName', box).focus(); return; }
      b.disabled = true;
      try {
        const r = await api('/api/keys', { method: 'POST', body: { name, scope: $('#akScope', box).value } });
        fresh = { key: r.key, view: r.created };
        st = r;
        render();
        $('#akKey', box)?.scrollIntoView({ block: 'nearest' });
        toast('Schlüssel erzeugt – jetzt kopieren, er wird nur einmal angezeigt.', 'ok');
      } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'revoke') {
      if (!(await ask({ title: `Schlüssel „${b.dataset.name}“ widerrufen?`, text: 'Agenten mit diesem Schlüssel verlieren sofort den Zugang. Das lässt sich nicht rückgängig machen.', ok: 'Widerrufen', danger: true }))) return;
      try {
        st = await api(`/api/keys/${encodeURIComponent(b.dataset.id)}`, { method: 'DELETE' });
        if (fresh?.view.id === b.dataset.id) fresh = null;
        render();
        toast('Schlüssel widerrufen.', 'ok');
      } catch (ex) { toast(ex.message, 'err'); }
    } else if (a === 'copyKey') copy(fresh?.key ?? '', 'Schlüssel');
    else if (a === 'copyCmd') copy(cliCmd(fresh?.key), 'Befehl');
    else if (a === 'copyJson') copy(jsonCfg(fresh?.key), 'Konfiguration');
  });
  load();
}
