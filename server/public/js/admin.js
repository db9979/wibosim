// Admin-Bereich: Übersicht, Einstellungen (aus dem Schema generiert), Spielerverwaltung, Spielsteuerung,
// Moderation (Kommentare, Aufsichtsverfahren), Audit-Log, Sicherungen und Testmail.
import { api, getToken, setToken } from './net.js';
import { toast, ask, openModal } from './ui.js';
import { initTheme, setTheme } from './theme.js';
import { initVersion } from './version.js';
import { esc, $, $$, int, num, eur, frac, when, dateY, countdown, ago, chg } from './util.js';
/** Handelstag als Datum (im Turbo-Modus „Tag N“) */
const dl = (d) => (Number.isFinite(Number(d)) ? esc(dayLbl(Number(d))) : '–');
import { icon } from './icons.js';
import { dayLbl, setDayDates } from './days.js';
import { glossSvg, MARK_SYMBOLS, POOL_SECTORS } from './logos.js';
import { initOps, opsHtml, loadOps, opsClick, opsSubmit, opsInput } from './adminops.js';
import { initEvtAdmin, evtAdminCard, loadEvtAdmin } from './adminevt.js';
import { initLettersAdmin, lettersAdminCard, loadLettersAdmin } from './adminexp.js';
import { sysWarnHtml, sysBackupHtml, loadSysBackup, sysBackupAction } from './sysbackup.js';
import { sysAlertsHtml, loadSysAlerts, sysAlertsAction, multiHtml, loadMulti, multiAction } from './syswatch.js';
import { initDataAdmin, dataHtml, loadData } from './admindata.js';
import { updHtml, loadUpd, updAction } from './adminupd.js';

let sec = 'overview';
let ov = null;          // Übersicht
let set = null;         // {values, schema, presets}
let filter = '';
let tours = null;       // Turniere (über die öffentliche Aktion „tournaments“)
let inv = null;         // Einladungen: {stats, codes}
const T_STATUS = { signup: 'Anmeldung', running: 'läuft', done: 'beendet', cancelled: 'abgesagt' };
const SECTIONS = { game: 'Spiel', news: 'Nachrichten', smtp: 'E-Mail' };
const PHASE = { closed: 'Börse geschlossen', preopen: 'Vorbörse', opening: 'Eröffnungsauktion', continuous: 'Fortlaufender Handel', closing: 'Schlussauktion' };

const TOPIC_NAMES = { oil: 'Ölpreis', gas: 'Gaspreis', rates: 'Zinsen', inflation: 'Inflation', usd: 'Dollar', gold: 'Gold', risk: 'Krisenrisiko', tariffs: 'Zölle', labor: 'Arbeitsmarkt', growth: 'Konjunktur', supply: 'Lieferketten' };
function updateHtml(u) {
  if (!u) return '';
  let txt;
  if (u.available) txt = `<span class="gold-t"><b>Neuere Version auf GitHub:</b> ${esc(u.latest)}${u.latestMessage ? ` – „${esc(u.latestMessage)}“` : ''}${u.latestDate ? ` (${when(Date.parse(u.latestDate))})` : ''}.</span> Mit automatischem Update wird sie in wenigen Minuten eingespielt (sobald das Image gebaut ist), sonst auf dem Pi <code>./scripts/deploy-pi.sh</code> ausführen.`;
  else if (u.latest) txt = '<span class="up">Aktuell – das ist der neueste Stand auf GitHub.</span>';
  else txt = `<span class="muted">Update-Prüfung: ${esc(u.error ?? 'noch nicht gelaufen')}</span>`;
  return `<p class="small" style="margin-top:10px">${txt} <button type="button" class="btn ghost" data-a="updateCheck">Jetzt prüfen</button> <button type="button" class="btn ghost" data-act="changelog">Änderungsprotokoll</button></p>`;
}
function newsStatusHtml(st) {
  if (!st) return '';
  if (st.mode !== 'llm') return '<p class="small muted">Auswertung: Regelwerk (kein Sprachmodell eingerichtet).</p>';
  const l = st.llm ?? {};
  return `<p class="small">Auswertung: Sprachmodell <b>${esc(st.model ?? '')}</b> mit Regelwerk als Rückfall · ${int(l.ok ?? 0)} ok · ${int(l.failed ?? 0)} Fehler${l.lastMs ? ` · zuletzt ${num(l.lastMs / 1000, 1)} s` : ''}${l.lastError ? ` · <span class="down">letzter Fehler: ${esc(l.lastError)}</span>` : ''}</p>`;
}
function analysisBox(label, r) {
  const topics = Object.entries(r.topics ?? {}).map(([k, v]) => `${esc(TOPIC_NAMES[k] ?? k)} ${v > 0 ? '▲' : '▼'} ${num(Math.abs(v) * 100, 0)} %`).join(', ') || '–';
  return `<div><h4 class="h4">${esc(label)}</h4><dl class="kv small">
    <dt>Relevant</dt><dd>${r.relevant ? 'ja' : 'nein'}</dd>
    <dt>Stimmung</dt><dd class="${r.sentiment > 0 ? 'up' : r.sentiment < 0 ? 'down' : ''}">${num(r.sentiment, 2)}</dd>
    <dt>Stärke</dt><dd>${num((r.strength ?? 0) * 100, 0)} %</dd>
    <dt>Branchen</dt><dd>${esc((r.sectors ?? []).map((k) => ov?.sectors?.[k] ?? k).join(', ') || '–')}</dd>
    <dt>Themen</dt><dd>${topics}</dd></dl>
    ${(r.reasons ?? []).length ? `<ul class="small muted">${r.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
}

async function action(actionName, body = {}, okMsg) {
  try {
    const r = await api('/api/admin/action', { method: 'POST', body: { action: actionName, ...body } });
    toast(okMsg ?? 'Gespeichert.', 'ok');
    await loadOverview();
    return r;
  } catch (e) {
    toast(/Kein passender Bieter/.test(e.message) ? `${e.message}: Für dieses Ziel gibt es kein deutlich größeres Unternehmen derselben oder einer benachbarten Branche – bitte einen Bieter auswählen.` : e.message, 'err');
    return null;
  }
}

// ================================================================ Übersicht
async function loadOverview() {
  ov = await api('/api/admin/overview');
  const ph = ov.phase;
  $('#aPhase').dataset.phase = ph.phase;
  $('#aPhaseLbl').textContent = PHASE[ph.phase] ?? ph.label;
  setDayDates(ov.dayDates);
  $('#aPhaseSub').textContent = `${dayLbl(ov.day, { wd: true })} · ${{ turbo: 'Turbo', hybrid: 'Echtzeit-Hybrid', realtime: 'Echtzeit pur' }[ph.timeMode] ?? ph.timeMode}`;
  render();
}

function overviewHtml() {
  const m = ov.macro;
  const online = ov.players.filter((p) => p.online).length;
  return `${sysWarnHtml(ov.sysWarnings)}<div class="card"><h2 class="card-h">Server</h2><div class="body"><div class="kpis big">
      <div><small>Spieler</small><b>${int(ov.players.length)}</b></div>
      <div><small>Verbindungen</small><b>${int(ov.online)}</b><small>${int(online)} Spieler online</small></div>
      <div><small>Saison</small><b>${int(ov.season.n)}</b><small>endet ${when(ov.season.endsAt)}</small></div>
      <div><small>Handelstag</small><b>${int(ov.day)}</b></div>
      <div><small>Phase</small><b class="small">${esc(PHASE[ov.phase.phase] ?? ov.phase.phase)}</b><small>bis ${when(ov.phase.endsAt)}</small></div>
      <div><small>Laufzeit</small><b>${countdown(ov.uptime * 1000)}</b></div>
      <div><small>Speicher</small><b>${int(ov.memoryMb)} MB</b></div>
      <div><small>Taktdauer</small><b>${num(ov.tickMs, 1)} ms</b></div>
      <div><small>E-Mail</small><b class="small">${ov.mailEnabled ? 'eingerichtet' : 'aus'}</b></div>
      <div><small>Version</small><b class="small">${esc(ov.version?.label ?? '–')}</b>${ov.version?.builtAt ? `<small>gebaut ${when(Date.parse(ov.version.builtAt))}</small>` : ''}</div>
    </div>${updateHtml(ov.update)}</div></div>
    <div class="grid2">
      <div class="card"><h2 class="card-h">Konjunktur</h2><div class="body"><dl class="kv">
        <dt>Leitzins</dt><dd>${num(m.rate, 2)} %</dd><dt>Inflation</dt><dd>${num(m.inflation, 1)} %</dd><dt>BIP</dt><dd>${num(m.gdp, 1)} %</dd>
        <dt>Arbeitslosigkeit</dt><dd>${num(m.unemployment, 1)} %</dd><dt>Stimmung</dt><dd>${num(m.sentiment * 100, 0)}</dd>
        <dt>Szenario</dt><dd>${esc(ov.scenario?.title ?? '–')}</dd><dt>Rating</dt><dd>${esc(ov.government?.budget?.rating ?? '–')}</dd></dl></div></div>
      <div class="card"><h2 class="card-h">Letzte Aufsichtsfälle</h2><div class="body">${ov.cases.slice(0, 6).map((c) => `<p class="small">${when(c.ts)} – <b>${esc(c.name)}</b>: ${esc(c.text)} ${c.fine ? `(${eur(c.fine)})` : '(Verwarnung)'}</p>`).join('') || '<p class="muted">Keine.</p>'}</div></div>
      ${inviteStatsHtml(ov.invites)}
      ${kiStatusHtml(ov.newsAnalysis?.hub)}
    </div>`;
}

/** Kurzstatus des Sprachmodells in der Übersicht, Einzelheiten im KI-Leitstand */
function kiStatusHtml(h) {
  if (!h) return '';
  const st = !h.configured ? '<span class="badge-s">nicht eingerichtet</span>' : h.breaker.open ? '<span class="badge-s short">Sicherung ausgelöst</span>' : '<span class="badge-s div">bereit</span>';
  const fb = h.purposes.reduce((a, p) => a + p.fallback, 0);
  return `<div class="card"><h2 class="card-h">Sprachmodell ${st}</h2><div class="body"><div class="kpis">
      <div><small>Antworten</small><b>${int(h.totals.ok)}</b></div><div><small>Vorlagen</small><b>${int(fb)}</b></div>
      <div><small>Warteschlange</small><b>${int(h.queue)}</b></div><div><small>Fehler</small><b class="${h.totals.failed ? 'down' : ''}">${int(h.totals.failed)}</b></div></div>
    <p class="small muted">${h.configured ? 'Fällt das Modell aus, laufen alle Texte mit Vorlagen weiter.' : 'Alle KI-Funktionen laufen mit Vorlagen.'} <button type="button" class="link-btn" data-goto="ki">KI-Leitstand öffnen</button></p></div></div>`;
}

// ================================================================ Einladungen
function inviteStatsHtml(st) {
  if (!st) return '';
  const mode = st.inviteOnly ? '<span class="badge-s halt">nur mit Einladung</span>' : st.enabled ? '<span class="badge-s div">aktiv</span>' : '<span class="badge-s">aus</span>';
  return `<div class="card"><h2 class="card-h">Einladungen ${mode}</h2><div class="body"><div class="kpis">
      <div><small>Mails verschickt</small><b>${int(st.mails)}</b>${st.mailRequests > st.mails ? `<small>${int(st.mailRequests)} Anfragen</small>` : ''}</div>
      <div><small>Registrierungen</small><b>${int(st.registered)}</b><small>${int(st.viaPlayers)} Spieler · ${int(st.viaCodes)} Codes</small></div>
      <div><small>Aktiv (erster Handel)</small><b>${int(st.active)}</b><small>${int(st.rewarded)} belohnt</small></div>
      <div><small>Abmeldungen</small><b>${int(st.optouts)}</b></div>
    </div>${st.mailLinkMissing ? '<p class="small warn"><b>Einladungsmails sind gesperrt:</b> In den Einstellungen (E-Mail) fehlt die „Adresse des Spiels (für Links)“. Ohne sie werden keine Einladungsmails verschickt, damit Links nie aus der Anfrage übernommen werden.</p>' : ''}<p class="small muted">Tageslimit ${int(st.dailyLimit)} Mails je Spieler. Codes verwalten unter <button type="button" class="linkish" data-a="goPlayers">Spieler</button>.</p></div></div>`;
}

async function loadInvites() {
  try { inv = await api('/api/admin/invites'); } catch (e) { toast(e.message, 'err'); return; }
  const el = $('#invAdmin');
  if (el) el.outerHTML = invitesAdminHtml();
}

const INV_STATE = { aktiv: 'div', aufgebraucht: '', widerrufen: 'short' };
function invitesAdminHtml() {
  if (!inv) return '<div class="card" id="invAdmin"><h2 class="card-h">Einladungscodes</h2><div class="body"><p class="muted">Lade …</p></div></div>';
  const st = inv.stats;
  return `<div class="card" id="invAdmin"><h2 class="card-h">Einladungscodes <span class="muted small">${st.inviteOnly ? 'Registrierung nur mit Einladung' : 'Registrierung offen'}</span></h2><div class="body">
    <p class="small muted">Codes für die ersten Spieler (oder eine Gruppe): einmalig oder für mehrere Registrierungen nutzbar. Spieler haben zusätzlich ihren eigenen Link. Das Konto über den Einrichtungscode ist immer möglich.</p>
    <form class="inline-form" id="invCodeForm"><label class="sr" for="invUses">Anzahl Registrierungen</label><input id="invUses" type="number" min="1" max="1000" value="1" style="max-width:110px" title="Anzahl Registrierungen">
      <label class="sr" for="invNote">Notiz</label><input id="invNote" maxlength="80" placeholder="Notiz, z. B. „Stammtisch“ (optional)"><button type="submit" class="btn">Code erzeugen</button></form>
    ${inv.codes.length ? `<div class="scroll-x"><table class="inv-codes"><thead><tr><th>Code</th><th>Notiz</th><th class="num">Genutzt</th><th>Status</th><th>Erstellt</th><th>Registriert</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>
      ${inv.codes.map((c) => `<tr><td><b class="code">${esc(c.code)}</b></td><td>${esc(c.note || '–')}</td><td class="num">${int(c.uses)} / ${int(c.max)}</td>
        <td><span class="badge-s ${INV_STATE[c.state] ?? ''}">${esc(c.state)}</span></td><td class="small">${dateY(c.created)} · ${esc(c.by)}</td>
        <td class="small">${esc(c.players.join(', ') || '–')}</td>
        <td>${c.state === 'aktiv' ? `<button type="button" class="btn sell small" data-a="invRevoke" data-code="${esc(c.code)}">Widerrufen</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">Noch keine Codes.</p>'}
  </div></div>`;
}

// ================================================================ Einstellungen
// Modelle des eingetragenen Sprachmodell-Servers abfragen und zur Auswahl anbieten (Endpunkt/Schlüssel auch ungespeichert)
async function loadLlmModels(quiet = false) {
  const sel = $('#llmModelSel'), msg = $('#llmModelMsg'), inp = $('#s-news-llmModel');
  if (!sel || !inp) return;
  const url = $('#s-news-llmUrl')?.value.trim() ?? '';
  if (!url) { if (!quiet) msg.textContent = 'Erst einen Endpunkt eintragen.'; return; }
  msg.textContent = 'Frage Modelle ab …';
  try {
    const r = await api('/api/admin/llm/models', { method: 'POST', feedback: !quiet, body: { url, key: $('#s-news-llmKey')?.value ?? '' } });
    const cur = inp.value.trim();
    const list = cur && !r.models.includes(cur) ? [cur, ...r.models] : r.models;
    sel.innerHTML = `<option value="">– Modell wählen –</option>${list.map((m) => `<option value="${esc(m)}" ${m === cur ? 'selected' : ''}>${esc(m)}${m === cur && !r.models.includes(m) ? ' (nicht gefunden)' : ''}</option>`).join('')}`;
    sel.hidden = false;
    msg.textContent = `${r.models.length} Modell${r.models.length === 1 ? '' : 'e'} gefunden (${r.via === 'ollama' ? 'Ollama' : 'OpenAI-kompatibel'}).`;
  } catch (e) { sel.hidden = true; msg.textContent = e.message; }
}

async function loadSettings() { set = await api('/api/admin/settings'); render(); }

const MAIL_PRESETS = {
  iCloud: { host: 'smtp.mail.me.com', port: 587, tls: 'starttls' },
  Gmail: { host: 'smtp.gmail.com', port: 587, tls: 'starttls' },
  GMX: { host: 'mail.gmx.net', port: 587, tls: 'starttls' },
  'web.de': { host: 'smtp.web.de', port: 587, tls: 'starttls' },
  Outlook: { host: 'smtp-mail.outlook.com', port: 587, tls: 'starttls' },
};
function fieldHtml(section, key, meta, value) {
  const id = `s-${section}-${key}`;
  const range = [meta.min !== null ? `min. ${num(meta.min, meta.min % 1 ? 4 : 0)}` : '', meta.max !== null ? `max. ${num(meta.max, meta.max % 1 ? 4 : 0)}` : ''].filter(Boolean).join(' · ');
  const hint = [meta.unit ? `Einheit: ${meta.unit}` : '', range, meta.unit === 'Anteil' || meta.unit === 'Anteil Depot' ? `= ${num(Number(value) * 100, 2)}\u00a0%` : ''].filter(Boolean).join(' · ');
  const data = `data-sec="${section}" data-key="${esc(key)}" data-type="${esc(meta.type)}"`;
  let input;
  if (meta.type === 'boolean') {
    input = `<label class="toggle"><input type="checkbox" id="${id}" ${data} ${value ? 'checked' : ''}><span></span><span class="sr">${esc(meta.label)}</span></label>`;
  } else if (meta.type === 'list') {
    return `<div class="set-row wide"><label for="${id}">${esc(meta.label)}<small>Ein Eintrag pro Zeile</small></label><textarea id="${id}" ${data}>${esc((value ?? []).join('\n'))}</textarea></div>`;
  } else if (meta.enum) {
    input = `<select id="${id}" ${data}>${Object.entries(meta.enum).map(([k, v]) => `<option value="${esc(k)}" ${k === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  } else if (meta.type === 'number') {
    input = `<input id="${id}" type="number" step="any" ${data} value="${esc(value)}" ${meta.min !== null ? `min="${meta.min}"` : ''} ${meta.max !== null ? `max="${meta.max}"` : ''}>`;
  } else {
    input = `<input id="${id}" type="${meta.secret ? 'password' : 'text'}" ${data} value="${esc(value ?? '')}" autocomplete="off">`;
  }
  const extra = key === 'timeMode' && section === 'game' ? `<div class="presets" id="presetHint"></div>` : '';
  // Textfelder und Auswahllisten bekommen die volle Breite (Beschriftung darüber), Zahlen, Uhrzeiten und Schalter stehen daneben
  const kind = meta.type === 'boolean' ? 'set-bool' : (meta.type === 'number' || meta.unit === 'Uhrzeit') && !meta.enum ? 'set-num' : 'set-stack';
  const after = key === 'llmModel' && section === 'news'
    ? `<div class="llm-pick"><button type="button" class="btn ghost small" data-a="llmModels">Modelle abfragen</button>
        <label class="sr" for="llmModelSel">Gefundenes Modell</label><select id="llmModelSel" hidden></select>
        <small class="muted" id="llmModelMsg" role="status"></small></div>` : '';
  return `<div class="set-row ${kind}"><label for="${id}">${esc(meta.label)}${hint ? `<small>${esc(hint)}</small>` : ''}${extra}</label>${input}${after}</div>`;
}

// Einstellungen nach Themen: links die Kategorien, rechts nur die Gruppen der gewählten Kategorie (alle Felder bleiben im DOM,
// damit „Änderungen speichern“ alles erfasst). Die Suche zeigt passende Felder aus allen Kategorien.
const SET_CATS = [
  ['time', 'Zeit & Handelszeiten', 'timer', ['Zeit', 'Abend & Wochenende']],
  ['market', 'Markt & Handel', 'chart-up', ['Markt', 'Gebühren & Orders', 'Leerverkauf & Margin', 'Steuern', 'Beteiligungen', 'Börsengänge', 'Abspaltung & Fusion', 'Börsenrückzug']],
  ['politics', 'Politik & Wirtschaft', 'scales', ['Politik', 'Wirtschaft & Szenarien', 'Bevölkerung']],
  ['players', 'Spieler & Gemeinschaft', 'users', ['Spieler & Saison', 'Clans & Fonds', 'Turniere']],
  ['rivals', 'Rivalen', 'swords', ['Rivalen']],
  ['safety', 'Aufsicht & Sicherheit', 'shield', ['Börsenaufsicht', 'Bot-Erkennung', 'KI-Agenten (MCP)', 'Mehrfachkonten']],
  ['news', 'Nachrichten & KI', 'news', ['Nachrichten', 'KI-Auswertung', 'KI-Funktionen']],
  ['energy', 'Energiedaten', 'bolt', ['Energiedaten']],
  ['mail', 'E-Mail', 'mail', ['E-Mail']],
  ['upkeep', 'Datenpflege & Betrieb', 'archive', ['Datenpflege', 'Sicherung außer Haus', 'Ausfall-Meldungen', 'Netz', 'Update-Fenster']],
  ['privacy', 'Datenschutz & Statistik', 'lock', ['Datenschutz & Statistik', 'Umfrage am Saisonende']],
];
let setCat = localStorage.getItem('wibo.admin.setCat') || 'time';
/** Querverweis als Link-Knopf, z. B. goSet('mail', 'Einstellungen → E-Mail') */
const goSet = (cat, label) => `<button type="button" class="link-btn" data-goto="settings" data-gocat="${cat}">${esc(label)}</button>`;
let setQuery = '';

// ---------------------------------------------------------------- Energiedaten: Status und „Jetzt abrufen“
let enStatus = null, enErr = '';
const enSign = (x, d = 0, unit = ' %') => (Number.isFinite(x) ? `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x), d)}${unit}` : '–');
function energyStatusHtml() {
  return `<div class="en-status" id="enStatus">${energyStatusBody()}</div>`;
}
function energyStatusBody() {
  const head = `<div class="admin-actions" style="margin-top:12px"><button type="button" class="btn ghost" data-a="energyFetch">${icon('refresh')} Jetzt abrufen</button><button type="button" class="btn ghost small" data-a="energyStatus">Status neu laden</button></div>`;
  if (enErr) return `${head}<p class="err-line">${esc(enErr)}</p>`;
  if (!enStatus) return `${head}<p class="muted small">Status wird geladen …</p>`;
  const { energy: e, feed: f } = enStatus;
  const src = Object.entries(f.sources ?? {}).map(([, x]) => `<tr><td>${esc(x.name)}</td><td>${x.ok === null || x.ok === undefined ? '<span class="muted">noch nicht abgerufen</span>' : x.ok ? '<span class="up">in Ordnung</span>' : '<span class="down">Fehler</span>'}</td><td class="num">${x.at ? when(x.at) : '–'}</td><td class="num">${x.okAt ? when(x.okAt) : '–'}</td><td class="en-err small">${x.error ? esc(x.error) : x.off ? 'abgeschaltet' : ''}</td></tr>`).join('');
  const P = e.power, G = e.gas, St = e.storage;
  const z = Object.entries(e.zRaw ?? {}).map(([k, v]) => `${esc(e.labels?.[k] ?? k)} ${num(v, 2)}${e.weights?.[k] !== undefined && e.weights[k] < 1 ? ` (Gewicht ${num(e.weights[k], 2)})` : ''}`).join(' · ');
  return `${head}
    <div class="kpis" style="margin-top:10px">
      <div><small>Energieindex</small><b>${num(e.index, 1)}</b><small>${e.active ? 'wirkt' : 'neutral'}</small></div>
      <div><small>Letzter Abruf</small><b>${f.lastRun ? when(f.lastRun) : '–'}</b><small>${f.running ? 'läuft gerade' : f.nextAt ? `nächster ${when(f.nextAt)}` : ''}</small></div>
      <div><small>Letzter Erfolg</small><b>${f.lastOk ? when(f.lastOk) : '–'}</b><small>${int(f.requests ?? 0)} Anfragen${f.fromCache ? ' · aus Zwischenspeicher' : ''}</small></div>
      <div><small>Gasspeicher-Quelle</small><b>${f.agsi ? 'AGSI+' : 'BNetzA'}</b><small>${f.agsi ? 'Schlüssel gesetzt' : 'ohne Schlüssel'}</small></div>
    </div>
    ${f.error ? `<p class="err-line">${esc(f.error)}</p>` : ''}
    <div class="scroll-x"><table class="small"><thead><tr><th>Quelle</th><th>Zustand</th><th class="num">Versuch</th><th class="num">Erfolg</th><th>Meldung</th></tr></thead><tbody>${src}</tbody></table></div>
    <dl class="kv">
      ${P ? `<dt>Strompreis</dt><dd>${int(P.price?.now)} €/MWh (üblich ${int(P.price?.normal)})</dd><dt>Stromverbrauch</dt><dd>${num((P.load?.now ?? 0) / 1000, 1)} GW (${enSign((P.load?.dev ?? 0) * 100, 1)})</dd><dt>Ökostrom</dt><dd>${num((P.ren?.now ?? 0) * 100, 0)} % (${enSign(P.ren?.dev, 1, ' Pp.')})</dd>` : '<dt>Strom</dt><dd class="muted">keine Daten</dd>'}
      ${G ? `<dt>Gasverbrauch KW ${int(G.kw)}</dt><dd>${int(G.now)} GWh/Tag (üblich ${int(G.normal)}, ${enSign(G.dev * 100)})</dd>` : '<dt>Gas</dt><dd class="muted">keine Daten</dd>'}
      ${St ? `<dt>Gasspeicher</dt><dd>${num(St.now, 1)} % (${esc(St.refLabel ?? '')} ${num(St.ref, 1)}, ${enSign(St.dev, 1, ' Pp.')})</dd>` : '<dt>Speicher</dt><dd class="muted">keine Daten</dd>'}
      <dt>Komponenten</dt><dd class="small">${z || '–'}</dd>
      <dt>Stärkste Wirkung</dt><dd class="small">${e.top?.length ? e.top.map((t) => `${esc(t.symbol)} ${enSign(t.pct, 1)}`).join(' · ') : 'keine'}</dd>
      <dt>Ziel je Branche</dt><dd class="small">${e.goals?.length ? e.goals.map((t) => `${esc(t.name)} ${enSign(t.pct, 1)}`).join(' · ') : 'neutral'}</dd>
      ${e.lastNews ? `<dt>Letzte Meldung</dt><dd class="small">${e.lastNews.at ? when(e.lastNews.at) : '–'}</dd>` : ''}
    </dl>`;
}
async function loadEnergyStatus() {
  try { enStatus = await api('/api/admin/energy'); enErr = ''; } catch (err) { enErr = err.message; }
  const el = $('#enStatus');
  if (el) el.innerHTML = energyStatusBody();
}
async function energyFetch() {
  try { enStatus = await api('/api/admin/energy/fetch', { method: 'POST' }); enErr = ''; toast('Energiedaten abgerufen.', 'ok'); } catch (err) { toast(err.message, 'err'); }
  const el = $('#enStatus');
  if (el) el.innerHTML = energyStatusBody();
}

// ---------------------------------------------------------------- Datenpflege: Größe, größte Tabellen, letzter Lauf, „Wartung jetzt“
let ukStatus = null, ukErr = '', ukBusy = false;
const mb = (b) => (!Number.isFinite(b) ? '–' : b < 1e6 ? `${int(Math.round(b / 1e3))} KB` : `${num(b / 1e6, b < 1e7 ? 1 : 0)} MB`);
const UK_TABLES = {
  daily_bars: 'Tagesbalken', fills: 'Journal (Fills)', meta: 'Spielzustand', players: 'Spieler', accounts: 'Battle- und Fondsdepots', orders: 'Orders',
  sessions: 'Sitzungen', comments: 'Kommentare', audit: 'Audit-Log', api_keys: 'Agenten-Schlüssel', energy_cache: 'Energiedaten (Zwischenspeicher)',
  dms: 'Private Nachrichten', dm_reports: 'Meldungen', invites: 'Einladungen', invite_optout: 'Einladungs-Sperren', invite_codes: 'Einladungscodes',
};
function upkeepHtml() { return `<div class="uk-status" id="ukStatus">${upkeepBody()}</div>`; }
function upkeepBody() {
  const head = `<div class="admin-actions" style="margin-top:12px"><button type="button" class="btn ghost" data-a="upkeepRun" ${ukBusy ? 'disabled aria-busy="true"' : ''}>${icon('wrench')} ${ukBusy ? 'Wartung läuft …' : 'Wartung jetzt'}</button><button type="button" class="btn ghost small" data-a="upkeepStatus">Status neu laden</button></div>`;
  if (ukErr) return `${head}<p class="err-line">${esc(ukErr)}</p>`;
  if (!ukStatus) return `${head}<p class="muted small">Status wird geladen …</p>`;
  const u = ukStatus, r = u.lastRun;
  const removed = r ? Object.entries(r.removed ?? {}).map(([k, n]) => `${esc(k)}: ${int(n)}`).join(' · ') : '';
  const vac = { vacuum: 'Datei neu geschrieben (VACUUM)', incremental: 'freier Platz zurückgegeben' };
  const max = Math.max(1, ...u.tables.map((t) => t.bytes ?? 0));
  return `${head}
    <div class="kpis" style="margin-top:10px">
      <div><small>Datenbank</small><b>${mb(u.size.db)}</b><small>${u.size.wal ? `+ ${mb(u.size.wal)} Protokoll (WAL)` : 'ohne offenes Protokoll'}</small></div>
      <div><small>Frei in der Datei</small><b>${mb(u.freePages * u.pageSize)}</b><small>Verdichtung: ${esc(u.autoVacuum)}</small></div>
      <div><small>Sicherungen</small><b>${mb(u.size.backups)}</b><small>Ordner „backups“</small></div>
      <div><small>Letzter Lauf</small><b>${r ? when(r.ts) : '–'}</b><small>${r ? `${r.by ? `von ${esc(r.by)}` : 'automatisch'} · ${int(r.ms)} ms` : u.enabled ? (u.turbo ? 'nach dem nächsten Börsenschluss' : `täglich ab ${int(u.hour)} Uhr`) : 'abgeschaltet'}</small></div>
    </div>
    ${r ? `<p class="small">${removed ? `Ausgedünnt: ${removed}.` : 'Nichts auszudünnen.'} ${r.vacuum ? `${vac[r.vacuum] ?? esc(r.vacuum)}.` : ''} Größe ${mb(r.sizeBefore)} → ${mb(r.sizeAfter)}.</p>` : ''}
    ${u.blocked ? `<p class="muted small">Automatischer Lauf wartet: ${esc(u.blocked)}.</p>` : ''}
    <h4 class="h4" style="margin-top:12px">Größte Tabellen</h4>
    <div class="scroll-x"><table class="small uk-tables"><thead><tr><th>Tabelle</th><th class="num">Zeilen</th><th class="num">Größe</th><th class="uk-bar-h"><span class="sr">Anteil</span></th></tr></thead><tbody>
      ${u.tables.map((t) => `<tr><td>${esc(UK_TABLES[t.name] ?? t.name)} <span class="muted">${esc(t.name)}</span></td><td class="num">${int(t.rows)}</td><td class="num">${t.bytes === null ? '–' : mb(t.bytes)}</td><td class="uk-bar-c"><span class="uk-bar" style="width:${Math.round(((t.bytes ?? 0) / max) * 100)}%"></span></td></tr>`).join('')}</tbody></table></div>
    <p class="muted small">Journale, Steuer, Ranglisten und Erfolge der Spieler werden nie gelöscht. Die Datenpflege läuft nur bei geschlossener Börse und nie während einer Sicherung.</p>`;
}
async function loadUpkeep() {
  try { ukStatus = await api('/api/admin/upkeep'); ukErr = ''; } catch (err) { ukErr = err.message; }
  for (const el of $$('.uk-status')) el.innerHTML = upkeepBody();
}
async function upkeepRun() {
  if (ukBusy) return;
  if (!(await ask({ title: 'Wartung jetzt starten?', text: 'Alte Daten werden nach den Einstellungen ausgedünnt und die Datenbank wird verdichtet. Das kann auf dem Raspberry Pi einige Sekunden dauern.', ok: 'Wartung starten' }))) return;
  ukBusy = true;
  for (const el of $$('.uk-status')) el.innerHTML = upkeepBody();
  try {
    const r = await api('/api/admin/upkeep/run', { method: 'POST' });
    ukStatus = r.view; ukErr = '';
    const n = Object.values(r.run.removed ?? {}).reduce((a, b) => a + b, 0);
    toast(n ? `${int(n)} alte Einträge ausgedünnt · ${mb(r.run.sizeBefore)} → ${mb(r.run.sizeAfter)}` : `Nichts auszudünnen · ${mb(r.run.sizeAfter)}`, 'ok', { title: 'Wartung erledigt' });
  } catch (err) { toast(err.message, 'err'); }
  ukBusy = false;
  for (const el of $$('.uk-status')) el.innerHTML = upkeepBody();
}

function groupExtraHtml(g) {
  if (g === 'Energiedaten') return energyStatusHtml();
  if (g === 'Datenpflege') return upkeepHtml();
  if (g === 'Sicherung außer Haus') return sysBackupHtml();
  if (g === 'Ausfall-Meldungen') return sysAlertsHtml();
  if (g === 'Update-Fenster') return updHtml();
  if (g === 'Mehrfachkonten') return '<p class="small muted" style="margin-top:8px">Auffällige Kontenpaare: <button type="button" class="link-btn" data-goto="bots">Bot-Erkennung &amp; Agenten → Mehrfachkonten</button>.</p>';
  if (g === 'KI-Funktionen') return '<p class="small muted" style="margin-top:8px">Status, Verbindungstest und Admin-Helfer: <button type="button" class="link-btn" data-goto="ki">KI-Leitstand</button>. Ohne Sprachmodell laufen alle Funktionen mit Vorlagen.</p>';
  if (g !== 'E-Mail') return '';
  return `<div class="presets" style="margin-top:10px">Vorlage: ${Object.keys(MAIL_PRESETS).map((k) => `<button type="button" class="btn ghost small" data-a="mailPreset" data-k="${esc(k)}">${esc(k)}</button>`).join(' ')}
    <small class="block muted">Füllt Server, Port und Verschlüsselung aus. Benutzer, Passwort eintragen, dann speichern und testen.</small></div><div class="inline-form" style="margin-top:10px"><label class="sr" for="testTo">Test-Empfänger</label><input id="testTo" type="email" placeholder="Empfänger (leer = eigene Adresse)"><button type="button" class="btn ghost" data-a="testmail">Testmail senden</button></div>
    <p class="small" style="margin-top:8px">Beispiel an dich: <button type="button" class="btn ghost small" data-a="testmail" data-kind="morning">Morgenbriefing</button> <button type="button" class="btn ghost small" data-a="testmail" data-kind="daily">Tagesbericht</button></p>`;
}

// ---------------------------------------------------------------- Nachrichtenquellen (Katalog, eigene Feeds, Prüfung)
const feedRes = {};       // Ergebnisse von „Feeds prüfen“ je Adresse (bleiben beim Neuzeichnen erhalten)
let feedCustom = [];      // eigene Feeds dieser Sitzung (auch abgewählte bleiben bis zum Neuladen sichtbar)
const FEED_ST = { ok: ['div', 'ok'], http: ['short', 'HTTP-Fehler'], timeout: ['short', 'Zeitüberschreitung'], nofeed: ['short', 'kein Feed'], error: ['short', 'nicht erreichbar'] };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const feedSel = (attr, u) => document.querySelector(`[${attr}="${CSS.escape(u)}"]`);

function feedStatusHtml(url) {
  const r = feedRes[url];
  if (r === 'busy') return '<span class="badge-s sending">wird geprüft</span>';
  if (!r) return '<span class="badge-s" title="Noch nicht vom Server aus abgerufen">ungeprüft</span>';
  const [cls, lbl] = FEED_ST[r.status] ?? ['short', r.status];
  return `<span class="badge-s ${cls}">${esc(r.status === 'http' ? `HTTP ${r.http}` : lbl)}</span>`;
}

function feedResultHtml(url) {
  const r = feedRes[url];
  if (!r || r === 'busy') return '';
  if (r.status !== 'ok') return `<p class="small down">${esc(r.error || FEED_ST[r.status]?.[1] || 'Fehler')}${r.ms ? ` · ${num(r.ms / 1000, 1)} s` : ''}</p>`;
  const samples = (r.samples ?? []).map((x) => {
    const topics = Object.entries(x.topics ?? {}).map(([k, v]) => `${esc(TOPIC_NAMES[k] ?? k)} ${v > 0 ? '▲' : '▼'}`).join(', ');
    const sectors = (x.sectors ?? []).map((k) => esc(ov?.sectors?.[k] ?? k)).join(', ');
    const mood = x.relevant ? `<span class="${x.sentiment > 0 ? 'up' : x.sentiment < 0 ? 'down' : ''}">Stimmung ${num(x.sentiment, 2)}</span>` : '<span class="muted">ohne Börsenbezug</span>';
    return `<li>${esc(x.title)}<small class="block">${mood}${topics ? ` · ${topics}` : ''}${sectors ? ` · ${sectors}` : ''}</small></li>`;
  }).join('');
  return `<p class="small">${r.source ? `${esc(r.source)} · ` : ''}${int(r.count)} Meldungen · ${num(r.share * 100, 0)} % vom Regelwerk erkannt · ${num(r.ms / 1000, 1)} s</p>
    ${samples ? `<details class="feed-samples"><summary>${int(r.samples.length)} Beispiele mit erkannter Wirkung</summary><ul class="small">${samples}</ul></details>` : ''}`;
}

function feedRowHtml(f, checked, custom) {
  const u = f.url;
  return `<li class="feed-row"><label class="check"><input type="checkbox" data-feed="${esc(u)}" ${checked ? 'checked' : ''}><span><b>${esc(f.name)}</b>
      <small class="block muted">${esc(hostOf(u))} · Gewicht ${num(f.weight, 1)}${f.on ? ' · empfohlen' : ''}</small></span></label>
    <span class="feed-st" data-st="${esc(u)}">${feedStatusHtml(u)}</span>
    ${custom ? `<button type="button" class="btn ghost small" data-a="feedRemove" data-url="${esc(u)}">Entfernen</button>` : ''}
    <div class="feed-res" data-res="${esc(u)}">${feedResultHtml(u)}</div></li>`;
}

function feedsHtml(active) {
  const F = set.feeds;
  const on = new Set(active);
  const known = new Set(F.catalog.map((f) => f.url));
  for (const u of active) if (!known.has(u) && !feedCustom.includes(u)) feedCustom.push(u);
  const cats = Object.entries(F.categories).map(([k, label]) => {
    const list = F.catalog.filter((f) => f.cat === k);
    if (!list.length) return '';
    const n = list.filter((f) => on.has(f.url)).length;
    return `<fieldset class="feed-cat"><legend>${esc(label)} <span class="muted small">${int(n)} von ${int(list.length)} aktiv</span></legend>
      <ul class="feed-list">${list.map((f) => feedRowHtml(f, on.has(f.url), false)).join('')}</ul></fieldset>`;
  }).join('');
  return `<div class="set-row wide feed-mgr" id="feedMgr" data-sec="news" data-key="feeds" data-type="feeds">
    <p class="small"><b>${int(active.length)} Feeds aktiv.</b> Verwendet werden nur Überschrift, Anrisstext und Link; die Quelle steht an jeder Meldung.
      Dieselbe Geschichte aus vielen Quellen wirkt nur einmal voll, und je Thema gilt ein Wirkungsbudget: Mehr Quellen bringen mehr Überblick, nicht mehr Kursausschläge.
      Die Adressen im Katalog sind unbestätigt, bis die Prüfung sie vom Server aus erreicht hat.</p>
    <div class="admin-actions"><button type="button" class="btn ghost" data-a="feedCheck">${icon('refresh')} Aktive Feeds prüfen</button>
      <button type="button" class="btn ghost" data-a="feedCheck" data-scope="all">Ganzen Katalog prüfen</button>
      <button type="button" class="btn ghost" data-a="feedRecommended">Empfohlene Auswahl</button></div>
    <p class="small muted" id="feedNote" aria-live="polite">Die Prüfung ruft jeden Feed einmal ab und zeigt, was das Regelwerk daraus machen würde – ohne Kursimpulse. Auswahl danach mit „Änderungen speichern“ übernehmen.</p>
    <div class="feed-cats">${cats}
    <fieldset class="feed-cat"><legend>Eigene Feeds</legend>${feedCustom.length ? `<ul class="feed-list">${feedCustom.map((u) => feedRowHtml({ url: u, name: hostOf(u), weight: F.customWeight, on: false }, on.has(u), true)).join('')}</ul>` : '<p class="small muted">Keine.</p>'}
      <div class="inline-form"><label class="sr" for="feedUrl">Adresse eines RSS- oder Atom-Feeds</label><input id="feedUrl" type="url" inputmode="url" placeholder="https://… (RSS oder Atom)" autocomplete="off"><button type="button" class="btn ghost" data-a="feedAdd">Hinzufügen</button></div>
    </fieldset></div></div>`;
}

const feedsCurrent = () => readField($('#feedMgr'));
function feedsRedraw(active) {
  const el = $('#feedMgr');
  if (!el) return;
  el.outerHTML = feedsHtml(active ?? feedsCurrent());
  $('#feedMgr').dispatchEvent(new Event('input', { bubbles: true }));
}

async function feedCheck(all) {
  const cur = feedsCurrent();
  const urls = all ? [...new Set([...set.feeds.catalog.map((f) => f.url), ...cur])] : cur;
  if (!urls.length) { toast('Keine Feeds ausgewählt.', 'info'); return; }
  const paint = () => {
    for (const u of urls) {
      const s = feedSel('data-st', u), d = feedSel('data-res', u);
      if (s) s.innerHTML = feedStatusHtml(u);
      if (d) d.innerHTML = feedResultHtml(u);
    }
  };
  for (const u of urls) feedRes[u] = 'busy';
  paint();
  $('#feedNote').textContent = `Prüfe ${int(urls.length)} Feeds – je Anbieter nacheinander, höchstens 8 s je Feed …`;
  try {
    const r = await api('/api/admin/feedcheck', { method: 'POST', body: { urls } });
    for (const x of r.results) feedRes[x.url] = x;
    const ok = r.results.filter((x) => x.status === 'ok').length;
    toast(`${int(ok)} von ${int(r.results.length)} Feeds erreichbar.`, ok === r.results.length ? 'ok' : 'info');
    const note = $('#feedNote');
    if (note) note.textContent = `Geprüft: ${int(ok)} von ${int(r.results.length)} erreichbar${r.cached ? ` (${int(r.cached)} Ergebnisse aus den letzten Minuten übernommen)` : ''}. Die Prüfung löst keine Kursimpulse aus.`;
  } catch (e) {
    toast(e.message, 'err');
    const note = $('#feedNote');
    if (note) note.textContent = e.message;
  }
  for (const u of urls) if (feedRes[u] === 'busy') delete feedRes[u];
  paint();
}

function feedAdd() {
  const inp = $('#feedUrl');
  const u = inp.value.trim();
  let ok = false;
  try { const x = new URL(u); ok = (x.protocol === 'http:' || x.protocol === 'https:') && !x.username && !x.password; } catch { /* ungültig */ }
  if (!ok) { toast('Bitte eine vollständige http- oder https-Adresse eingeben.', 'err'); inp.focus(); return; }
  const active = feedsCurrent();
  if (active.includes(u)) { toast('Dieser Feed ist schon aktiv.', 'info'); return; }
  feedsRedraw([...active, u]);
  toast('Feed hinzugefügt – am besten gleich prüfen, dann speichern.', 'ok');
}

function feedRemove(u) {
  feedCustom = feedCustom.filter((x) => x !== u);
  feedsRedraw(feedsCurrent().filter((x) => x !== u));
}

function feedRecommended() {
  const keep = feedsCurrent().filter((u) => !set.feeds.catalog.some((f) => f.url === u));
  feedsRedraw([...set.feeds.recommended, ...keep]);
  toast('Empfohlene Auswahl eingetragen (eigene Feeds bleiben) – zum Übernehmen speichern.', 'info');
}

function settingsHtml() {
  if (!set) return '<p class="muted">Lade …</p>';
  // Gruppen über alle Bereiche (Spiel, Nachrichten, E-Mail) einsammeln
  const groups = new Map();
  for (const [section, entries] of Object.entries(set.schema)) {
    for (const [k, meta] of Object.entries(entries)) {
      if (section === 'news' && k === 'feeds' && set.feeds) continue;   // eigene Karte (Feed-Verwaltung)
      if (!groups.has(meta.group)) groups.set(meta.group, []);
      groups.get(meta.group).push([section, k, meta]);
    }
  }
  const known = new Set(SET_CATS.flatMap((c) => c[3]));
  const cats = [...SET_CATS];
  const rest = [...groups.keys()].filter((g) => !known.has(g));
  if (rest.length) cats.push(['other', 'Sonstiges', 'gear', rest]);
  if (!cats.some((c) => c[0] === setCat)) setCat = cats[0][0];
  const nav = cats.map(([id, label, ic, gs]) => {
    const n = gs.reduce((a, g) => a + (groups.get(g)?.length ?? 0), 0);
    return `<button type="button" class="set-cat" data-setcat="${id}" ${id === setCat ? 'aria-current="true"' : ''}>${icon(ic)}<span class="set-cat-l">${esc(label)}</span><span class="set-cat-n" data-catn="${id}" title="Geänderte, noch nicht gespeicherte Felder"></span><small>${int(n)}</small></button>`;
  }).join('');
  const panes = cats.map(([id, label, , gs]) => `<div class="set-pane" data-pane="${id}" ${id === setCat ? '' : 'hidden'}>
      <h2 class="set-pane-h">${esc(label)}</h2>
      ${gs.filter((g) => groups.has(g)).map((g) => `<div class="card set-card"><h3 class="card-h">${esc(g)}</h3><div class="body">
        ${groups.get(g).map(([section, k, meta]) => fieldHtml(section, k, meta, set.values[section][k])).join('')}
        ${groupExtraHtml(g)}
      </div></div>`).join('')}
      ${id === 'news' && set.feeds ? `<div class="card set-card"><h3 class="card-h">Nachrichtenquellen (RSS-Feeds)</h3><div class="body">${feedsHtml(set.values.news.feeds ?? [])}</div></div>` : ''}
    </div>`).join('');
  return `<div class="card set-bar"><div class="body admin-actions">
      <button type="button" class="btn" data-a="saveSettings">Änderungen speichern</button>
      <button type="button" class="btn ghost" data-a="resetSettings">Verwerfen</button>
      <span class="muted small" id="setChanged">Keine Änderungen.</span>
      <label class="sr" for="setSearch">Einstellung suchen</label><input id="setSearch" type="search" placeholder="Einstellung suchen …" value="${esc(setQuery)}" autocomplete="off"></div>
      <p class="err-line pad" id="setErr" role="alert"></p></div>
    <div class="set-layout"><nav class="set-nav" aria-label="Kategorien der Einstellungen">${nav}</nav>
      <div class="set-main"><p class="muted" id="setNoHit" hidden>Keine Einstellung gefunden.</p>${panes}</div></div>`;
}

// Kategorie wechseln bzw. Suchfilter anwenden (ohne Neuzeichnen, damit Eingaben erhalten bleiben)
function applySetView() {
  const q = setQuery.trim().toLowerCase();
  for (const b of $$('#sec-settings [data-setcat]')) {
    if (!q && b.dataset.setcat === setCat) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
  let hits = 0;
  for (const pane of $$('#sec-settings [data-pane]')) {
    if (!q) {
      pane.hidden = pane.dataset.pane !== setCat;
      for (const el of pane.querySelectorAll('.set-card, .set-row')) el.hidden = false;
      continue;
    }
    let paneHit = false;
    for (const card of pane.querySelectorAll('.set-card')) {
      const groupHit = card.querySelector('.card-h').textContent.toLowerCase().includes(q);
      let cardHit = false;
      for (const row of card.querySelectorAll('.set-row')) {
        const hit = groupHit || row.textContent.toLowerCase().includes(q);
        row.hidden = !hit;
        if (hit) { cardHit = true; hits++; }
      }
      card.hidden = !cardHit;
      if (cardHit) paneHit = true;
    }
    pane.hidden = !paneHit;
  }
  const nohit = $('#setNoHit');
  if (nohit) nohit.hidden = !q || hits > 0;
}

function updateCatCounts() {
  for (const b of $$('#sec-settings [data-catn]')) {
    const n = $(`#sec-settings [data-pane="${b.dataset.catn}"]`)?.querySelectorAll('.set-row.changed').length ?? 0;
    b.textContent = n ? String(n) : '';
  }
}

function readField(el) {
  const t = el.dataset.type;
  if (t === 'boolean') return el.checked;
  if (t === 'list') return el.value.split('\n').map((s) => s.trim()).filter(Boolean);
  if (t === 'feeds') return [...el.querySelectorAll('[data-feed]')].filter((c) => c.checked).map((c) => c.dataset.feed);
  if (t === 'number') return el.value === '' ? NaN : Number(el.value);
  return el.value;
}

function diffSettings() {
  const patch = {};
  const changed = [];
  for (const el of $$('#sec-settings [data-key]')) {
    const s = el.dataset.sec, k = el.dataset.key;
    const v = readField(el);
    const cur = set.values[s][k];
    const same = JSON.stringify(v) === JSON.stringify(cur);
    el.closest('.set-row').classList.toggle('changed', !same);
    if (!same) { (patch[s] ??= {})[k] = v; changed.push(set.schema[s][k].label); }
  }
  return { patch, changed };
}

function updatePresetHint() {
  const el = $('#presetHint');
  const sel = $('#s-game-timeMode');
  if (!el || !sel) return;
  const p = set.presets[sel.value];
  if (!p || sel.value === set.values.game.timeMode) { el.textContent = 'Beim Wechsel des Zeitmodus werden dessen Voreinstellungen übernommen (sofern nicht gleichzeitig geändert).'; return; }
  el.textContent = `Wechsel übernimmt: ${Object.entries(p).map(([k, v]) => `${set.schema.game[k]?.label ?? k} ${num(v, v % 1 ? 3 : 0)}${set.schema.game[k]?.unit ? ` ${set.schema.game[k].unit}` : ''}`).join(' · ')}`;
}

async function saveSettings() {
  const { patch, changed } = diffSettings();
  $('#setErr').textContent = '';
  if (!changed.length) { toast('Keine Änderungen.', 'info'); return; }
  for (const el of $$('#sec-settings input[type=number]')) {
    if (!el.checkValidity()) { $('#setErr').textContent = `${set.schema[el.dataset.sec][el.dataset.key].label}: Wert außerhalb des erlaubten Bereichs.`; el.focus(); return; }
  }
  if (patch.game?.timeMode && !(await ask({ title: 'Zeitmodus wechseln?', text: `Der Zeitmodus wird auf „${set.schema.game.timeMode.enum[patch.game.timeMode]}“ umgestellt. Zugehörige Voreinstellungen (Takt, Kalender, Saisonlänge …) werden übernommen.`, ok: 'Umstellen' }))) return;
  try {
    const r = await api('/api/admin/settings', { method: 'PUT', body: patch });
    set = r;
    toast(r.changed.length ? `Gespeichert: ${r.changed.join(', ')}` : 'Gespeichert (keine Änderung).', 'ok');
    render();
  } catch (e) {
    $('#setErr').textContent = e.message;
    toast(e.message, 'err', { title: 'Nicht gespeichert' });
  }
}

// ================================================================ Spieler
function playersHtml() {
  const f = filter.toLowerCase();
  const list = ov.players.filter((p) => !f || p.name.toLowerCase().includes(f) || (p.email ?? '').toLowerCase().includes(f)).sort((a, b) => b.equity - a.equity);
  return `<div class="card"><div class="body admin-actions"><label class="sr" for="pFilter">Spieler filtern</label><input id="pFilter" placeholder="Name oder E-Mail filtern" value="${esc(filter)}"><span class="muted small">${int(list.length)} von ${int(ov.players.length)}</span></div>
    <div class="body flush scroll-x"><table><thead><tr><th>Spieler</th><th class="num">Depot</th><th class="num">Trades</th><th class="num">Level</th><th class="num">Elo</th><th>Aufsicht</th><th>Status</th><th>Aktionen</th></tr></thead><tbody>
    ${list.map((p) => {
      const muted = p.mutedUntil > Date.now();
      const st = [p.online ? '<span class="online">● online</span>' : `<span class="muted">${p.lastSeen ? ago(p.lastSeen) : '–'}</span>`, p.isAdmin ? '<span class="badge-s earn">Admin</span>' : '', p.banned ? '<span class="badge-s short">gesperrt</span>' : '', p.locked ? '<span class="badge-s halt">Depot gesperrt</span>' : '', muted ? `<span class="badge-s halt">stumm bis ${when(p.mutedUntil)}</span>` : ''].filter(Boolean).join(' ');
      const c = p.compliance ?? {};
      const d = `data-id="${esc(p.id)}" data-name="${esc(p.name)}"`;
      return `<tr><td><b>${esc(p.name)}</b>${p.rival ? ` <span class="ki-badge" title="Computergesteuerter Rivale">KI</span>${p.rival.active ? '' : ' <span class="muted small">pausiert</span>'}` : ''}<small class="block muted">${p.rival ? 'computergesteuert' : esc(p.email || 'keine E-Mail')} · seit ${dateY(p.joined)}</small></td>
        <td class="num">${eur(p.equity, 0)}${p.shortValue ? `<small class="block muted">Short ${eur(p.shortValue, 0)}</small>` : ''}</td><td class="num">${int(p.trades)}</td><td class="num">${int(p.level)}</td><td class="num">${int(p.elo)}</td>
        <td class="small">${int(c.cases)} Fälle · ${int(c.fines)} Bußgelder${c.finedTotal ? ` (${eur(c.finedTotal, 0)})` : ''}</td><td>${st}</td>
        <td><div class="row-actions">
          <button type="button" class="btn ghost small" data-p="cash" ${d}>Geld / Nachschuss</button>
          ${p.rival ? '' : `<button type="button" class="btn ghost small" data-p="${muted ? 'unmute' : 'mute'}" ${d}>${muted ? 'Stumm aufheben' : 'Stummschalten'}</button>`}
          ${c.cases ? `<button type="button" class="btn ghost small" data-p="clearCompliance" ${d}>Aufsicht zurücksetzen</button>` : ''}
          ${p.rival ? '' : `<button type="button" class="btn ghost small" data-p="admin" data-v="${p.isAdmin ? '0' : '1'}" ${d}>${p.isAdmin ? 'Admin entziehen' : 'Zum Admin machen'}</button>`}
          <button type="button" class="btn ghost small" data-p="reset" ${d}>Depot zurücksetzen</button>
          <button type="button" class="btn ${p.banned ? 'ghost' : 'sell'} small" data-p="${p.banned ? 'unban' : 'ban'}" ${d}>${p.banned ? 'Entsperren' : 'Sperren'}</button>
          <button type="button" class="btn sell small" data-p="delete" ${d}>Löschen</button>
        </div></td></tr>`;
    }).join('')}</tbody></table></div></div>`;
}

async function playerAction(b) {
  const { id, name } = b.dataset;
  const a = b.dataset.p;
  if (a === 'cash') {
    const v = await ask({ title: `Geld für ${name}`, text: 'Positiver Betrag = Gutschrift (Nachschuss), negativer Betrag = Belastung. Der Spieler wird benachrichtigt.', input: { label: 'Betrag in €', type: 'number', value: '10000', step: 'any' }, ok: 'Buchen' });
    if (v === null || v === '') return;
    const n = Number(v);
    if (!Number.isFinite(n) || n === 0) { toast('Ungültiger Betrag', 'err'); return; }
    await action('cash', { id, value: n }, `${eur(n)} für ${name} gebucht.`);
  } else if (a === 'mute') {
    const v = await ask({ title: `${name} stummschalten`, text: 'Der Spieler kann für diese Zeit keine Kommentare schreiben.', input: { label: 'Dauer in Minuten', type: 'number', value: '60', min: 1, max: 43200 }, ok: 'Stummschalten' });
    if (v === null) return;
    await action('mute', { id, value: Number(v) || 60 }, `${name} ist stummgeschaltet.`);
  } else if (a === 'unmute') await action('unmute', { id }, `Stummschaltung für ${name} aufgehoben.`);
  else if (a === 'clearCompliance') { if (await ask({ title: 'Aufsichtsakte zurücksetzen?', text: `Verfahren, Verwarnungen und Bußgeldzähler von ${name} werden auf null gesetzt.` })) await action('clearCompliance', { id }, 'Aufsichtsakte zurückgesetzt.'); }
  else if (a === 'admin') {
    const on = b.dataset.v === '1';
    if (await ask({ title: on ? `${name} zum Admin machen?` : `${name} die Admin-Rechte entziehen?`, text: on ? 'Admins können alle Einstellungen ändern und Spieler verwalten.' : 'Der Spieler verliert den Zugriff auf diesen Bereich.', ok: on ? 'Admin machen' : 'Entziehen', danger: !on })) await action('admin', { id, value: on }, 'Rechte geändert.');
  } else if (a === 'reset') {
    if (await ask({ title: `Depot von ${name} zurücksetzen?`, text: 'Alle Positionen, Orders und das laufende Battle werden gelöscht; der Spieler startet mit dem Startkapital neu.', typed: name, ok: 'Zurücksetzen', danger: true })) await action('reset', { id }, `Depot von ${name} zurückgesetzt.`);
  } else if (a === 'ban') {
    if (await ask({ title: `${name} sperren?`, text: 'Alle Sitzungen werden beendet, Orders gestrichen und Battles annulliert.', typed: name, ok: 'Sperren', danger: true })) await action('ban', { id }, `${name} ist gesperrt.`);
  } else if (a === 'unban') { if (await ask({ title: `${name} entsperren?` })) await action('unban', { id }, `${name} ist entsperrt.`); }
  else if (a === 'delete') {
    if (await ask({ title: `${name} endgültig löschen?`, text: 'Das Konto wird unwiderruflich gelöscht. Dies kann nicht rückgängig gemacht werden.', typed: name, ok: 'Endgültig löschen', danger: true })) await action('delete', { id }, `${name} wurde gelöscht.`);
  }
}

// ================================================================ Spielsteuerung
// Unter-Reiter (z. B. in der Spielsteuerung): alle Bereiche bleiben im DOM, nur der gewählte ist sichtbar
const subtab = { control: localStorage.getItem('wibo.admin.sub.control') || 'events' };
function subtabsHtml(group, tabs) {
  return `<div class="subtabs" role="tablist" aria-label="Bereiche">${tabs.map(([id, label, ic]) => `<button type="button" role="tab" data-group="${group}" data-subtab="${id}" aria-selected="${id === subtab[group]}">${icon(ic)} ${esc(label)}</button>`).join('')}</div>`;
}
const panel = (group, id, html) => `<div class="subpanel" role="tabpanel" data-group-panel="${group}" data-panel="${id}" ${subtab[group] === id ? '' : 'hidden'}>${html}</div>`;
function setSubtab(group, id) {
  subtab[group] = id;
  localStorage.setItem(`wibo.admin.sub.${group}`, id);
  for (const b of $$(`[data-group="${group}"][data-subtab]`)) b.setAttribute('aria-selected', String(b.dataset.subtab === id));
  for (const p of $$(`[data-group-panel="${group}"]`)) p.hidden = p.dataset.panel !== id;
}

const CONTROL_TABS = [['events', 'Ereignisse & Meldungen', 'megaphone'], ['econ', 'Wirtschaft & Politik', 'scales'], ['rivals', 'Rivalen', 'swords'], ['tours', 'Turniere', 'trophy'], ['marks', 'Logos', 'image'], ['reset', 'Neu aufsetzen', 'refresh']];
function controlHtml() {
  const sectors = Object.entries(ov.sectors ?? {});
  if (!CONTROL_TABS.some((t) => t[0] === subtab.control)) subtab.control = 'events';
  return `${subtabsHtml('control', CONTROL_TABS)}${panel('control', 'events', `<div class="grid2">
    <div class="card"><h2 class="card-h">Ereignisse auslösen</h2><div class="body">
      <div class="admin-actions"><button type="button" class="btn ghost" data-a="centralBank">Zentralbank jetzt tagen lassen</button>
        <button type="button" class="btn ghost" data-a="nextBill">Laufende Abstimmung beenden</button>
        <button type="button" class="btn ghost" data-a="backup">Sicherung erstellen</button></div>
      <div class="admin-actions"><label for="earnSym">Quartalszahlen für</label><select id="earnSym">${ov.symbols.map((s) => `<option>${esc(s)}</option>`).join('')}</select><button type="button" class="btn ghost" data-a="earnings">zum nächsten Handelstag</button></div>
      <h3 class="h4">Saison</h3>
      <p class="small">Saison ${int(ov.season.n)} endet regulär ${when(ov.season.endsAt)}. Vorzeitiges Beenden setzt alle Depots zurück und erstellt Rückblicke.</p>
      <button type="button" class="btn sell" data-a="endSeason">Saison jetzt beenden …</button>
    </div></div>
    <div class="card"><h2 class="card-h">Meldungen</h2><div class="body">
      <h3 class="h4">Eilmeldung in die Spielwelt</h3>
      <div class="field"><label for="nTitle">Schlagzeile (fiktiv, mind. 5 Zeichen)</label><input id="nTitle" maxlength="200" placeholder="z. B. Wiborien beschließt Konjunkturpaket" title="Beispiel: Regierung von Wiborien beschließt Konjunkturpaket"></div>
      <div class="field"><label for="nSent">Stimmung: <b id="nSentV">0,5</b> (−1 negativ … +1 positiv)</label><input id="nSent" type="range" min="-1" max="1" step="0.1" value="0.5"></div>
      <fieldset><legend>Betroffene Sektoren</legend><div class="sector-picks">${sectors.map(([k, v]) => `<label class="check"><input type="checkbox" data-sector="${esc(k)}"> ${esc(v)}</label>`).join('')}</div></fieldset>
      <button type="button" class="btn" data-a="news">Meldung senden</button>
      <h3 class="h4">Nachrichten-Auswertung testen</h3>
      ${newsStatusHtml(ov.newsAnalysis)}
      <div class="inline-form"><label class="sr" for="ntTitle">Schlagzeile zum Testen</label><input id="ntTitle" maxlength="300" placeholder="z. B. Ölpreis steigt kräftig" title="Beispiel: Ölpreis steigt nach Förderkürzung kräftig"><button type="button" class="btn ghost" data-a="newsTest">Auswerten</button></div>
      <div id="ntOut" aria-live="polite"></div>
      <h3 class="h4">Durchsage an alle Spieler</h3>
      <div class="inline-form"><label class="sr" for="bcText">Text der Durchsage</label><input id="bcText" maxlength="300" placeholder="Text der Durchsage"><button type="button" class="btn ghost" data-a="broadcast">Senden</button></div>
    </div></div></div>
    `)}
    ${panel('control', 'econ', econHtml())}
    ${panel('control', 'rivals', rivalsHtml() || '<p class="muted">Rivalen sind nicht verfügbar.</p>')}
    ${panel('control', 'tours', `<div class="card"><h2 class="card-h">Turniere (K.-o.-System)</h2><div class="body" id="tourAdmin"><p class="muted">Lade …</p></div></div>${evtAdminCard}`)}
    ${panel('control', 'marks', `<div class="card"><h2 class="card-h">${icon('image')} Logo-Pool für Börsenneulinge</h2><div class="body" id="marksAdmin"><p class="muted">Lade …</p></div></div>`)}
    ${panel('control', 'reset', `<div class="card"><h2 class="card-h">${icon('refresh')} Börse neu aufsetzen (mit Vorgeschichte)</h2><div class="body" id="phAdmin">${phHtml()}</div></div>`)}`;
}

// ================================================================ Rivalen
const MIND_KIND = { view: 'Lagebild', comment: 'Kommentar' };
function mindHtml(r) {
  const m = r.mind;
  if (!m) return '';
  if (!m.on) return `<p class="small"><b>Sprachmodell:</b> aus – ${esc(m.reason ?? 'ausgeschaltet')}. Die Rivalen spielen nach ihren Regeln.</p>`;
  const s = m.stats ?? {};
  return `<h3 class="h4">Sprachmodell</h3>
    <p class="small">Anfragen diese Stunde: <b>${int(m.used)}</b> von ${int(m.limit)} · erfolgreich ${int(s.ok)} · fehlgeschlagen ${int(s.failed)}${s.lastMs ? ` · zuletzt ${int(s.lastMs)} ms` : ''}${s.lastError ? ` · letzter Fehler: <span class="down">${esc(s.lastError)}</span>` : ''}</p>
    ${m.log?.length ? `<details><summary class="small">Letzte Gedanken und Texte (${int(m.log.length)})</summary><ul class="plain small">${m.log.map((l) => `<li><span class="muted">${when(l.ts)} · ${esc(l.name)} · ${esc(MIND_KIND[l.kind] ?? l.kind)}:</span> ${esc(l.text)}</li>`).join('')}</ul></details>` : ''}`;
}
function rivalsHtml() {
  const r = ov.rivals;
  if (!r) return '';
  return `<div class="card"><h2 class="card-h">Rivalen (computergesteuert)</h2><div class="body">
    <p class="small">Aktiv: <b>${int(r.list.filter((x) => x.active).length)}</b> · gewünscht: ${int(r.desired)} · Menschen (letzte 7 Tage): ${int(r.humans)}.
      Anzahl, Auffüllen, Ligen und Verhalten stellst du unter <button type="button" class="btn ghost small" data-goto="settings" data-gocat="rivals">Einstellungen → Rivalen</button> ein.</p>
    ${r.list.length ? `<div class="scroll-x"><table><thead><tr><th>Rivale</th><th>Charakter</th><th>Status</th><th class="num">Rendite</th><th class="num">Trades</th><th>Partei</th></tr></thead><tbody>
      ${r.list.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.title)}</td><td>${x.active ? (x.inBattle ? '<span class="badge-s earn">im Battle</span>' : '<span class="online">● aktiv</span>') : '<span class="muted">pausiert</span>'}</td>
        <td class="num">${chg(x.returnPct)}</td><td class="num">${int(x.trades)}</td><td>${esc(x.party ?? '–')}</td></tr>${x.view?.note ? `<tr class="sub-row"><td colspan="6" class="small muted">${icon('chat')} ${esc(x.view.note)} <span class="muted">· Stimmung ${num(x.view.mood, 1)} · Risiko ${num(x.view.risk, 1)}${Object.keys(x.view.sectors ?? {}).length ? ` · ${esc(Object.entries(x.view.sectors).map(([k, v]) => `${ov.sectors?.[k] ?? k} ${v > 0 ? '+' : ''}${num(v, 1)}`).join(', '))}` : ''}${Object.keys(x.view.assets ?? {}).length ? ` · ${esc(Object.entries(x.view.assets).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${num(v, 1)}`).join(', '))}` : ''}</span></td></tr>` : ''}`).join('')}</tbody></table></div>` : '<p class="muted">Noch keine Rivalen angelegt.</p>'}
    ${mindHtml(r)}
    ${r.removed?.length ? `<p class="small">${int(r.removed.length)} gelöschte Rivalen werden nicht neu angelegt. <button type="button" class="btn ghost small" data-a="rivalsRestore">Wieder zulassen</button></p>` : ''}
    <p class="muted small">Rivalen löschen, zurücksetzen oder sperren: unter „Spieler“ (Kennzeichen „KI“).</p>
  </div></div>`;
}

/** Laufende und letzte Abspaltungen/Fusionen (Übersicht) */
function corpActionsAdmin(ca) {
  const sp = ca.spinoff ?? {}, mg = ca.merger ?? {};
  const rows = [
    ...(sp.pending ?? []).map((x) => `Abspaltung ${esc(x.parent)} → ${esc(x.name)} (${esc(x.symbol)}), ${int(x.ratio)} : 1, Stichtag ${dl(x.recordDay)}`),
    ...(mg.deals ?? []).map((d) => `Fusion ${esc(d.buyer)} ← ${esc(d.target)}, ${num(d.ratio, 3)} je Aktie, ${d.stage === 'vote' ? `HV ${dl(d.voteDay)}` : 'HV zugestimmt'}, Vollzug ${dl(d.endDay)} (Chance ${Math.round(d.p * 100)} %)`),
  ];
  const past = [...(sp.history ?? []).slice(0, 3).map((h) => `${esc(h.parent)} → ${esc(h.symbol)} (${dl(h.day)}${h.status === 'done' ? '' : ', abgebrochen'})`), ...(mg.history ?? []).slice(0, 3).map((h) => `${esc(h.target)} → ${esc(h.buyer)} (${dl(h.day)}, ${h.status === 'done' ? 'vollzogen' : 'gescheitert'})`)];
  return `${rows.length ? `<ul class="plain small">${rows.map((r) => `<li>${r}</li>`).join('')}</ul>` : '<p class="muted small">Keine Abspaltung oder Fusion angekündigt.</p>'}${past.length ? `<p class="muted small">Zuletzt: ${past.join(' · ')}</p>` : ''}`;
}

// ================================================================ Wirtschaft & Politik
function econHtml() {
  const scs = Object.entries(ov.scenarios ?? {});
  const stocks = ov.stockSymbols ?? ov.symbols ?? [];
  const opts = (list, sel) => list.map((s) => `<option ${s === sel ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const gv = ov.government;
  const b = gv?.budget ?? {};
  const short = (id) => gv?.parties?.find((p) => p.id === id)?.short ?? id;
  const offers = ov.corporate?.offers ?? [];
  const trials = ov.corporate?.trials ?? [];
  return `<div class="grid2">
    <div class="card"><h2 class="card-h">Wirtschaft &amp; Politik</h2><div class="body">
      <h3 class="h4">Szenario</h3>
      <p class="small">Aktuell: <b>${esc(ov.scenario?.title ?? '–')}</b>${ov.scenario?.desc ? ` <span class="muted">– ${esc(ov.scenario.desc)}</span>` : ''}</p>
      <div class="admin-actions"><label for="scSel">Szenario</label><select id="scSel">${scs.map(([k, v]) => `<option value="${esc(k)}" ${k === ov.scenario?.id ? 'selected' : ''}>${esc(v.title)}</option>`).join('')}</select>
        <button type="button" class="btn ghost" data-a="scenario">Sofort anwenden …</button></div>
      <p class="muted small" id="scDesc">${esc(ov.scenarios?.[ov.scenario?.id]?.desc ?? scs[0]?.[1]?.desc ?? '')}</p>
      <h3 class="h4">Unternehmensereignisse</h3>
      <div class="admin-actions"><label for="toTarget">Übernahme: Ziel</label><select id="toTarget">${opts(stocks)}</select>
        <label for="toBidder">Bieter</label><select id="toBidder"><option value="">automatisch</option>${opts(stocks)}</select>
        <button type="button" class="btn ghost" data-a="takeover">Angebot auslösen</button></div>
      <div class="admin-actions"><label for="mgTarget">Fusion (Aktientausch): Ziel</label><select id="mgTarget"><option value="">automatisch</option>${opts(stocks)}</select>
        <label for="mgBuyer">Käufer</label><select id="mgBuyer"><option value="">automatisch</option>${opts(stocks)}</select>
        <button type="button" class="btn ghost" data-a="merger">Fusion ankündigen</button></div>
      <div class="admin-actions"><label for="spSym">Abspaltung: Konzern</label><select id="spSym"><option value="">automatisch</option>${opts(stocks)}</select>
        <label for="spName">Name der Tochter</label><input id="spName" maxlength="40" placeholder="automatisch">
        <label for="spRatio">Verhältnis</label><select id="spRatio"><option value="">automatisch</option>${[1, 2, 3, 4, 5, 8, 10, 20].map((n) => `<option value="${n}">${n} : 1</option>`).join('')}</select>
        <button type="button" class="btn ghost" data-a="spinoff">Abspaltung ankündigen</button></div>
      ${ov.corpActions ? corpActionsAdmin(ov.corpActions) : ''}
      <div class="admin-actions"><label for="corpSym">Aktie</label><select id="corpSym">${opts(stocks)}</select>
        <button type="button" class="btn ghost" data-a="capitalIncrease">Kapitalerhöhung</button>
        <button type="button" class="btn ghost" data-a="buyback">Aktienrückkauf</button>
        <button type="button" class="btn ghost" data-a="trial">Studie ankündigen</button>
        <button type="button" class="btn ghost" data-a="agm">Hauptversammlung einberufen</button>
        <button type="button" class="btn sell" data-a="delist">Von der Börse nehmen …</button></div>
      <div class="admin-actions"><label for="splitRatio">Aktiensplit</label><select id="splitRatio"><option value="auto">automatisch (nach Kurs)</option>${['2:1', '3:1', '4:1', '5:1', '10:1', '1:5', '1:10', '1:20'].map((r) => `<option value="${r}">${r}${r.startsWith('1:') ? ' (Zusammenlegung)' : ''}</option>`).join('')}</select>
        <label for="splitMode">Zeitpunkt</label><select id="splitMode"><option value="now">sofort (sonst zum nächsten Handelsbeginn)</option><option value="announce">ankündigen (Vorlauf laut Einstellungen)</option></select>
        <button type="button" class="btn ghost" data-a="split">Split jetzt …</button></div>
      ${ov.splits?.pending?.length ? `<p class="muted small">Angekündigte Splits: ${ov.splits.pending.map((x) => `${esc(x.symbol)} ${int(x.num)}:${int(x.den)} (${dl(x.day)})`).join(' · ')}</p>` : ''}
      ${ov.delisted?.length ? `<p class="muted small">Zuletzt eingestellt: ${ov.delisted.slice(0, 5).map((d) => `${esc(d.symbol)} (${dl(d.day)}, ${esc({ insolvency: 'Insolvenz', takeover: 'Squeeze-out', squeeze: 'Squeeze-out (Spieler)', admin: 'Spielleitung', merger: 'Fusion' }[d.reason] ?? d.reason)}, ${eur(d.price)})`).join(' · ')}</p>` : ''}
      <h3 class="h4">Rohstoffe</h3>
      <div class="field"><label for="oilSize">Ölschock: <b id="oilSizeV">+0,15</b> <small>(log. Größe, + = knapper/teurer, − = mehr Förderung)</small></label><input id="oilSize" type="range" min="-0.5" max="0.5" step="0.05" value="0.15"></div>
      <button type="button" class="btn ghost" data-a="oilShock">Ölschock auslösen</button>
      <button type="button" class="btn ghost" data-a="gasEvent">Gasmarkt-Ereignis (Erdgas) auslösen</button>
      <button type="button" class="btn ghost" data-a="cryptoEvent">Krypto-Ereignis (WiboCoin) auslösen</button>
      <h3 class="h4">Börsengang</h3>
      <div class="admin-actions"><label for="ipoSector">Branche</label><select id="ipoSector"><option value="">automatisch</option>${Object.entries(ov.sectors ?? {}).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select>
        <label for="ipoName">Name</label><input id="ipoName" maxlength="40" placeholder="automatisch">
        <button type="button" class="btn ghost" data-a="ipo">Börsengang ankündigen</button></div>
      ${ov.stories ? `<h3 class="h4">Firmengeschichte</h3>
      <div class="admin-actions"><label for="styPick">Firma</label><select id="styPick">${ov.stories.list.map((x) => `<option value="${esc(x.symbol)}">${esc(x.symbol)} – ${esc(x.name)} (${x.by === 'ki' ? 'KI' : 'Vorlage'}${x.pending ? ', wird geschrieben' : ''})</option>`).join('')}</select>
        <button type="button" class="btn ghost" data-a="storyRewrite">Geschichte neu schreiben …</button></div>
      <p class="muted small">${int(ov.stories.ki)} KI-Fassungen, ${int(ov.stories.vorlage)} Vorlagen. Neu schreiben ersetzt die Geschichte sofort durch eine neue Vorlage; mit Sprachmodell folgt eine neue KI-Fassung.</p>` : ''}
      <h3 class="h4">Wahl</h3>
      <p class="small">Die Parlamentswahl findet regulär zur Saisonmitte statt${gv?.election && !gv.election.done ? ` (${when(gv.election.at)})` : ''}.</p>
      <button type="button" class="btn sell" data-a="election">Wahl jetzt abhalten …</button>
    </div></div>
    <div class="card"><h2 class="card-h">Regierung &amp; Haushalt <span class="muted small">nur lesen</span></h2><div class="body">
      ${gv ? `<dl class="kv">
        <dt>Koalition</dt><dd>${gv.coalition ? `${gv.coalition.parties.map((id) => esc(short(id))).join('/')} (${int(gv.coalition.seats)} von ${int(gv.seatsTotal)} Sitzen)` : 'keine Mehrheit'}</dd>
        <dt>Regierungschef/in</dt><dd>${esc(gv.coalition?.head ?? '–')}</dd>
        <dt>Sitze</dt><dd>${gv.parties.filter((p) => p.seats).map((p) => `${esc(p.short)} ${int(p.seats)}`).join(' · ')}</dd>
        <dt>Spielerparteien</dt><dd>${gv.parties.filter((p) => !p.npc).map((p) => `${esc(p.short)} (${int(p.members)})`).join(', ') || 'keine'}</dd>
        <dt>Wahl</dt><dd>${gv.election?.done ? 'abgehalten' : `${when(gv.election?.at)} · ${int(gv.election?.voters)} Stimmen`}</dd>
        <dt>Misstrauensvotum</dt><dd>${gv.noConfidence ? `läuft bis ${when(gv.noConfidence.endsAt)} (${esc((gv.noConfidence.alt ?? []).join('/'))})` : 'keins'}</dd>
        <dt>Schulden</dt><dd>${num(b.debt, 1)} % des BIP</dd>
        <dt>Defizit</dt><dd>${num(b.deficit, 2)} % (strukturell ${num(b.structural, 2)} %)</dd>
        <dt>Rating</dt><dd>${esc(b.rating ?? '–')}${b.crisis ? ' <span class="badge-s short">Haushaltskrise</span>' : ''}</dd>
        <dt>Risikoaufschlag</dt><dd>${num(b.riskPremium, 2)} Pp.</dd>
        <dt>Lobbyspenden</dt><dd>${int(gv.lobby?.length)} Einträge</dd>
      </dl>` : '<p class="muted">Keine Daten.</p>'}
      <h3 class="h4">Laufende Unternehmensereignisse</h3>
      ${offers.length || trials.length ? `<ul class="plain">${offers.map((o) => `<li>Übernahme ${esc(o.bidder)} → ${esc(o.target)}: ${eur(o.price)} (${frac(o.probability, 0)}, noch ${int(o.daysLeft)} T, ${int(o.tenderedTotal)} St. angedient)</li>`).join('')}
        ${trials.map((t) => `<li>Studie ${esc(t.drug)} (${esc(t.symbol)}): ${dl(t.day)}, ${frac(t.p, 0)}</li>`).join('')}</ul>` : '<p class="muted small">Keine.</p>'}
    </div></div></div>`;
}

// ================================================================ Turniere
const durLabel = (m) => (m >= 1440 ? `${num(m / 1440, m % 1440 ? 1 : 0)} Tag(e)` : m >= 60 ? `${num(m / 60, m % 60 ? 1 : 0)} Std.` : `${m} Min.`);
const localInput = (ts) => { const d = new Date(ts - new Date(ts).getTimezoneOffset() * 60_000); return d.toISOString().slice(0, 16); };

async function loadTours() {
  try { tours = (await api('/api/action/tournaments', { method: 'POST', body: {} })).tournaments; } catch (e) { toast(e.message, 'err'); return; }
  const el = $('#tourAdmin');
  if (!el) return;
  const modes = Object.entries(tours.modes ?? {});
  el.innerHTML = `<div class="grid2">
    <form id="tourForm">
      <h3 class="h4">Neues Turnier</h3>
      <div class="field"><label for="tName">Name</label><input id="tName" maxlength="40" required minlength="3" placeholder="z. B. Herbstpokal"></div>
      <div class="field"><label for="tSize">Teilnehmer</label><select id="tSize">${tours.sizes.map((n) => `<option value="${n}" ${n === 8 ? 'selected' : ''}>${n} Spieler</option>`).join('')}</select></div>
      <div class="field"><label for="tMode">Battle-Modus</label><select id="tMode">${modes.map(([k, m]) => `<option value="${esc(k)}" title="${esc(m.desc)}" ${k === 'arena' ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select><small class="muted block">${modes.map(([, m]) => `<b>${esc(m.name)}</b>: ${esc(m.desc)}`).join(' · ')}</small></div>
      <div class="field"><label for="tDur">Rundendauer</label><select id="tDur">${tours.durations.map((d, i) => `<option value="${d}" ${i === 1 ? 'selected' : ''}>${esc(durLabel(d))}</option>`).join('')}</select></div>
      <div class="field"><label for="tEnd">Anmeldeschluss</label><input id="tEnd" type="datetime-local" value="${localInput(Date.now() + 3_600_000)}"></div>
      <button type="submit" class="btn">Turnier anlegen</button>
      <p class="muted small">Wöchentliche Turniere lassen sich unter ${goSet('players', 'Einstellungen → Turniere')} automatisch anlegen.</p>
    </form>
    <div><h3 class="h4">Turniere</h3>${tours.list.length ? `<table><thead><tr><th>Turnier</th><th>Status</th><th class="num">Spieler</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>
      ${tours.list.map((t) => `<tr><td><b>${esc(t.name)}</b><small class="block muted">${esc(t.modeName)} · ${esc(durLabel(t.durationMin))}${t.status === 'signup' ? ` · bis ${when(t.signupEndsAt)}` : ''}${t.winnerName ? ` · Sieger ${esc(t.winnerName)}` : ''}</small></td>
        <td>${esc(T_STATUS[t.status] ?? t.status)}${t.status === 'running' ? ` <small class="muted">(${esc(t.rounds[t.round]?.name ?? '')})</small>` : ''}</td><td class="num">${int(t.count)} / ${int(t.size)}</td>
        <td><div class="row-actions">${t.status === 'signup' ? `<button type="button" class="btn ghost small" data-a="tourStart" data-id="${esc(t.id)}" data-name="${esc(t.name)}">Jetzt starten</button>` : ''}${['signup', 'running'].includes(t.status) ? `<button type="button" class="btn sell small" data-a="tourCancel" data-id="${esc(t.id)}" data-name="${esc(t.name)}">Absagen</button>` : ''}</div></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Noch keine Turniere.</p>'}</div></div>`;
}

// ================================================================ Logo-Pool
let marks = null;       // Übersicht vom Server (markpool.js)
let markN = 0;
const MK_STATUS = { used: 'vergeben', locked: 'gesperrt', free: 'frei', fixed: 'fest' };
/** Logo als Inline-SVG mit eigenem Verweis-Präfix (die Admin-Seite hat kein Logo-Sprite) */
const markPic = (sym, o, size = 40, name = '') => `<svg class="mk-pic" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${glossSvg(sym, name, `mk_g${++markN}_`, o)}</svg>`;
async function loadMarks() {
  try { marks = await api('/api/admin/marks'); } catch (e) { toast(e.message, 'err'); return; }
  const el = $('#marksAdmin');
  if (el) el.innerHTML = marksHtml();
}
function marksHtml() {
  const m = marks;
  const used = m.pool.filter((x) => x.status === 'used').length, locked = m.pool.filter((x) => x.status === 'locked').length;
  const firmRows = m.firms.map((f) => `<tr><td>${markPic(f.symbol, { mark: f.mark, sector: f.sector }, 28, f.name)}</td><td><b>${esc(f.name)}</b><small class="block muted">${esc(f.symbol)} · ${esc(f.sectorName)}${f.day ? ` · seit ${dl(f.day)}` : ''}</small></td>
    <td>${f.mark ? `<code>${esc(f.mark)}</code>` : '<span class="badge-s">Generator</span>'}</td>
    <td><button type="button" class="btn ghost small" data-a="markPick" data-sym="${esc(f.symbol)}">Andere Marke …</button></td></tr>`).join('');
  const tile = (pic, label, status, sub, title = '') => `<li class="mk-tile mk-${status}"${title ? ` title="${esc(title)}"` : ''}>${pic}<span class="mk-key">${esc(label)}</span><span class="mk-st">${esc(MK_STATUS[status])}</span>${sub ? `<small>${sub}</small>` : ''}</li>`;
  const bySec = POOL_SECTORS.map((sec) => {
    const list = m.pool.filter((x) => x.sector === sec);
    const info = m.sectors[sec];
    return `<h3 class="h4">${esc(info?.name ?? sec)} <small class="muted">${int(info?.free ?? 0)} von ${int(info?.total ?? 0)} frei</small></h3><ul class="mk-grid">${list.map((x) => tile(markPic('X', { mark: x.key }), `Nr. ${x.key.split('-').pop()}`, x.status,
      x.status === 'used' ? `an ${esc(x.name)} (${esc(x.symbol)})` : x.status === 'locked' ? `bis ${dl(x.until)}${x.lastName ? ` · zuletzt ${esc(x.lastName)}` : ''}` : x.lastName ? `zuletzt ${esc(x.lastName)}` : '')).join('')}</ul>`;
  }).join('');
  const fixed = MARK_SYMBOLS.map((sym) => tile(markPic(sym, {}), sym, 'fixed', '')).join('');
  return `<p class="small">Jeder Börsenneuling bekommt eine freie Marke seiner Branche; zwei gelistete Firmen tragen nie dieselbe. Geht eine Firma von der Börse, ist ihre Marke
      <b>${int(m.lockDays)} Handelstage</b> gesperrt (${goSet('market', 'Einstellungen → Börsengänge')}). Ist der Pool einer Branche leer, erzeugt das Spiel ein Logo aus Branchenfarbe, Branchensymbol und Anfangsbuchstabe.
      Heute ist ${esc(dayLbl(m.day, { wd: true }))} · ${int(used)} vergeben · ${int(locked)} gesperrt · ${int(m.pool.length - used - locked)} frei.</p>
    <h3 class="h4">Börsenneulinge</h3>
    ${m.firms.length ? `<div class="scroll-x"><table class="mk-firms"><thead><tr><th><span class="sr">Logo</span></th><th>Firma</th><th>Marke</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>${firmRows}</tbody></table></div>` : '<p class="muted">Noch keine Börsenneulinge.</p>'}
    <h3 class="h4">Pool nach Branche</h3>${bySec}
    <details class="mk-fixed"><summary class="small">Feste Marken der Startfirmen und Anlageklassen (${int(MARK_SYMBOLS.length)})</summary><ul class="mk-grid">${fixed}</ul></details>`;
}
/** Andere freie Marke für einen Börsenneuling wählen (eigene Branche zuerst) */
function markPick(sym) {
  const f = marks?.firms.find((x) => x.symbol === sym);
  if (!f) return;
  const free = marks.pool.filter((x) => x.status === 'free');
  const own = free.filter((x) => x.sector === f.sector), other = free.filter((x) => x.sector !== f.sector);
  const btn = (x) => `<button type="button" class="mk-opt" data-key="${esc(x.key)}" aria-label="Marke ${esc(x.key)} (${esc(marks.sectors[x.sector]?.name ?? x.sector)})">${markPic('X', { mark: x.key }, 44)}<small>${esc(x.key.replace(/^p-/, ''))}</small></button>`;
  const { el, close } = openModal(`<h2>Marke für ${esc(f.name)}</h2>
    <p class="small muted">Aktuell: ${f.mark ? esc(f.mark) : 'Generator-Logo'}. Die bisherige Marke wird sofort wieder frei.</p>
    <h3 class="h4">${esc(f.sectorName)}</h3>${own.length ? `<div class="mk-opts">${own.map(btn).join('')}</div>` : '<p class="muted small">Keine freie Marke in dieser Branche.</p>'}
    ${other.length ? `<details><summary class="small">Andere Branchen (${int(other.length)})</summary><div class="mk-opts">${other.map(btn).join('')}</div></details>` : ''}`, { wide: true, label: `Marke für ${f.name}` });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('.mk-opt');
    if (!b) return;
    close();
    action('mark', { value: { symbol: sym, key: b.dataset.key } }, `${f.name} trägt jetzt ${b.dataset.key}.`);   // lädt Übersicht und Logos neu
  });
}

// ================================================================ Börse neu aufsetzen (mit Vorgeschichte)
let ph = null;          // Status vom Server (prehistory.js)
let phPoll = null;
const PH_KIND = { cb: 'bank', law: 'parliament', politics: 'ballot', election: 'ballot', scenario: 'flag', macro: 'flame', ipo: 'rocket', corporate: 'handshake', crash: 'chart-down', rally: 'chart-up', halt: 'warn' };
const dateDe = (ts) => new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const isoDe = (iso) => (iso ? iso.split('-').reverse().join('.') : '–');
const pctS = (x, d = 1) => (x === null || x === undefined ? '–' : `${x >= 0 ? '+' : '−'}${num(Math.abs(x), d)} %`);

async function loadPrehistory() {
  clearTimeout(phPoll);
  try { ph = await api('/api/admin/prehistory'); } catch (e) { toast(e.message, 'err'); return; }
  const el = $('#phAdmin');
  if (!el) return;
  // Eingaben beim Neuzeichnen behalten (Polling während der Simulation)
  const typed = $('#phConfirm')?.value ?? '';
  const mood = $('#phMood')?.value;
  el.innerHTML = phHtml();
  if ($('#phConfirm')) $('#phConfirm').value = typed;
  if (mood && $('#phMood')) $('#phMood').value = mood;
  if (ph.state === 'running' || ph.state === 'applying') phPoll = setTimeout(() => { if (sec === 'control' && $('#phAdmin')) loadPrehistory(); }, 1000);
}

/** Jahresverlauf als Liniendiagramm (Inline-SVG): alle Indizes auf 100 = erster Tag, WIBO-10 hervorgehoben */
function phChart(series) {
  const W = 720, H = 240, L = 44, R = 12, T = 12, B = 26;
  const all = series.map((s) => ({ ...s, rel: s.points.map(([t, v]) => [t, (v / s.points[0][1]) * 100]) }));
  const ts = all.flatMap((s) => s.rel.map((p) => p[0]));
  const vs = all.flatMap((s) => s.rel.map((p) => p[1]));
  if (!ts.length) return '';
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  let lo = Math.min(...vs, 100), hi = Math.max(...vs, 100);
  const pad = (hi - lo) * 0.08 || 5; lo -= pad; hi += pad;
  const x = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const step = (hi - lo) > 120 ? 40 : (hi - lo) > 60 ? 20 : (hi - lo) > 25 ? 10 : 5;
  const grid = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="ph-grid${v === 100 ? ' base' : ''}"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="ph-ax">${v}</text>`);
  const months = [];
  const d = new Date(t0); d.setDate(1); d.setMonth(d.getMonth() + 1);
  for (; d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) {
    const xx = x(d.getTime()).toFixed(1);
    months.push(`<line x1="${xx}" x2="${xx}" y1="${T}" y2="${H - B}" class="ph-grid"/><text x="${xx}" y="${H - 8}" text-anchor="middle" class="ph-ax">${esc(d.toLocaleDateString('de-DE', { month: 'short' }))}</text>`);
  }
  const lines = all.map((s, i) => `<polyline class="ph-line ph-l${i}${s.id === 'WIBO10' ? ' main' : ''}" points="${s.rel.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).reverse().join('');
  const legend = all.map((s, i) => `<span class="ph-key"><i class="ph-l${i}"></i>${esc(s.name)} ${pctS((s.points[s.points.length - 1][1] / s.points[0][1] - 1) * 100)}</span>`).join('');
  return `<figure class="ph-fig"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Simulierter Jahresverlauf der Indizes (erster Tag = 100)">${grid.join('')}${months.join('')}${lines}</svg>
    <figcaption class="small muted">Indizes, erster Handelstag = 100: ${legend}</figcaption></figure>`;
}

function phPreviewHtml(r) {
  const p = r.preview, st = p.stats;
  const stocks = (list) => list.map((x) => `${esc(x.name)} <span class="${x.chg >= 0 ? 'up' : 'down'}">${pctS(x.chg)}</span>`).join(', ');
  return `<h3 class="h4">${icon('chart-up')} Vorschau: ${esc(p.moodTitle)} · ${int(r.days)} Handelstage (${isoDe(r.startDate)} – ${isoDe(r.endDate)})</h3>
    ${phChart(p.series)}
    <div class="ph-stats">
      <div class="stat"><small>WIBO-10</small><b class="num">${num(st.wiboEnd ?? 0, 0)}</b><span class="${(st.wiboChg ?? 0) >= 0 ? 'up' : 'down'}">${pctS(st.wiboChg)}</span></div>
      <div class="stat"><small>Hoch / Tief</small><b class="num">${num(st.wiboHigh ?? 0, 0)} / ${num(st.wiboLow ?? 0, 0)}</b><span class="down">max. ${pctS(st.maxDrawdown)}</span></div>
      <div class="stat"><small>Leitzins</small><b class="num">${num(st.rate, 2)} %</b><span>${int(st.cbMoves)} Zinsschritte</span></div>
      <div class="stat"><small>Politik</small><b>${int(st.elections)} Wahl${st.elections === 1 ? '' : 'en'}</b><span>${int(st.laws)} Gesetze${st.coalition ? ` · ${esc(st.coalition)}` : ''}</span></div>
      <div class="stat"><small>Unternehmen</small><b class="num">${int(st.quarters)}</b><span>Quartalsberichte · ${int(st.agms)} HV · ${int(st.ipos)} Börsengänge</span></div>
    </div>
    <p class="small">Abschnitte des Jahres: ${p.phases.map((x) => esc(x)).join(' → ')}</p>
    <p class="small">Gewinner: ${stocks(st.best)}<br>Verlierer: ${stocks(st.worst)}</p>
    <details open><summary>Wichtigste Ereignisse (${int(p.events.length)})</summary>
      <ul class="plain ph-events">${p.events.map((e) => `<li><span class="muted num">${dateDe(e.ts)}</span> ${icon(PH_KIND[e.kind] ?? 'news')} <span>${esc(e.text)}</span></li>`).join('')}</ul></details>
    <details><summary>Rückblick in den Nachrichten</summary><ul class="plain small">${r.retro.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>
    <p class="small muted">Gerechnet in ${num(r.ms / 1000, 1)} s · Startwert ${esc(String(r.seed))}</p>`;
}

function phHtml() {
  if (!ph) return '<p class="muted">Lade …</p>';
  const moods = Object.entries(ph.moods ?? {});
  const moodSel = (label) => `<div class="field"><label for="phMood">${label}</label><select id="phMood">${moods.map(([k, m]) => `<option value="${esc(k)}" ${k === ph.mood ? 'selected' : ''} title="${esc(m.desc)}">${esc(m.title)}</option>`).join('')}</select>
      <small class="muted block">${moods.map(([, m]) => `<b>${esc(m.title)}</b>: ${esc(m.desc)}`).join(' · ')}</small></div>`;
  const confirm = `<div class="field"><label for="phConfirm">Zur Bestätigung <b>${esc(ph.confirmText)}</b> eintippen</label><input id="phConfirm" autocomplete="off" spellcheck="false" placeholder="${esc(ph.confirmText)}"></div>`;
  const intro = `<p class="small">Die Engine rechnet die letzten zwölf Monate im Zeitraffer durch – <b>${int(ph.plan.days)} echte Handelstage</b> vom ${isoDe(ph.plan.from)} bis ${isoDe(ph.plan.to)} mit Feiertagen, Konjunktur, Zentralbank, Quartalszahlen, Dividenden, Hauptversammlungen, Börsengängen, Gesetzen und einer Wahl. Erdgas folgt den echten Jahreszeiten, alle Meldungen sind erfunden. Danach startet das Spiel am heutigen Tag mit dieser Lage; Charts, Indizes, Bilanz- und Ratinghistorie haben ein Jahr Verlauf.</p>
    <div class="grid2 small"><div><b>${icon('check')} Bleibt erhalten</b><ul><li>Konten, Passwörter, Sitzungen, Admin-Rechte</li><li>Freunde, Erfahrungspunkte, Level, Erfolge</li><li>Clans (Fonds werden ausgezahlt), Einladungen, Rivalen</li><li>Spielerparteien, Analysten-Ruf, Ruhmeshalle</li></ul></div>
    <div><b>${icon('refresh')} Startet neu</b><ul><li>Depots mit Startkapital wie zum Saisonstart</li><li>Orders, Hebelprodukte, laufende Battles</li><li>Saison-Wertung: nächste Saison, ohne Rückblick und Ligawertung für die abgebrochene</li><li>Kurse, Unternehmen, Wirtschaft und Politik aus der Simulation</li></ul></div></div>`;
  const last = ph.lastApplied ? `<p class="small muted">Zuletzt neu aufgesetzt ${when(ph.lastApplied.ts)} (Saison ${int(ph.lastApplied.season)}, Sicherung ${esc(ph.lastApplied.backup)}).</p>` : '';
  if (ph.state === 'running' || ph.state === 'applying') {
    const pr = ph.progress ?? { done: 0, total: 1 };
    const pctDone = Math.round((pr.done / Math.max(1, pr.total)) * 100);
    return `${ph.state === 'applying' ? `<p>${icon('hourglass')} <b>Übernehme den neuen Spielstand …</b></p>` : `<p>${icon('hourglass')} <b>Simuliere das Vorjahr</b> (${esc(ph.moods?.[ph.mood]?.title ?? ph.mood)}) – Tag ${int(pr.done)} von ${int(pr.total)}${pr.date ? ` · ${isoDe(pr.date)}` : ''}</p>`}
      <div class="ph-bar" role="progressbar" aria-label="Fortschritt der Simulation" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pctDone}"><span style="width:${pctDone}%"></span></div>
      <p class="small muted">${ph.state === 'applying' ? `${icon('lock')} Wartungsmodus: Spieler sehen einen Hinweis, Aufträge werden kurz nicht angenommen.` : `${icon('info')} Das Spiel läuft während der Rechnung normal weiter. Pausiert wird erst beim Übernehmen, für wenige Sekunden.`}</p>
      ${ph.state === 'running' ? '<div class="admin-actions"><button type="button" class="btn ghost" data-a="phDiscard">Abbrechen</button></div>' : ''}`;
  }
  if (ph.state === 'ready' && ph.result) {
    return `${phPreviewHtml(ph.result)}
      <p class="small">${icon('warn')} <b>Übernehmen</b> legt zuerst eine Sicherung an (unter Protokoll → Sicherungen herunterladbar und wiederherstellbar), setzt alle Depots auf Startkapital und lädt bei allen Spielern die Seite neu. Bis dahin läuft das Spiel normal weiter; Aufträge aus dieser Zeit verfallen beim Übernehmen.</p>
      ${confirm}
      <div class="admin-actions"><button type="button" class="btn sell" data-a="phApply">${icon('check')} Übernehmen</button>
        <button type="button" class="btn ghost" data-a="phReroll">${icon('refresh')} Neu würfeln</button>
        <button type="button" class="btn ghost" data-a="phDiscard">Verwerfen</button></div>
      ${moodSel('Stimmung beim Neu würfeln')}`;
  }
  return `${intro}
    ${ph.state === 'error' ? `<p class="down">${icon('warn')} Die Simulation ist fehlgeschlagen: ${esc(ph.error ?? '')}</p>` : ''}
    ${moodSel('Stimmung fürs Jahr')}
    ${confirm}
    <div class="admin-actions"><button type="button" class="btn" data-a="phStart">${icon('chart-up')} Vorjahr simulieren</button></div>
    <p class="small muted">Die ersten Tage werden grob gerechnet (${int(ph.coarseTicks)} Takte im Handel), die letzten ${int(ph.fullDays)} im Minutentakt. Während Simulation und Vorschau läuft das Spiel normal weiter; danach siehst du eine Vorschau und entscheidest.</p>
    ${last}`;
}

async function phAction(act) {
  const confirm = $('#phConfirm')?.value.trim() ?? '';
  const mood = $('#phMood')?.value;
  const post = (body) => api('/api/admin/prehistory', { method: 'POST', body });
  try {
    if (act === 'phDiscard') {
      if (!await ask({ title: ph?.state === 'running' ? 'Simulation abbrechen?' : 'Vorschau verwerfen?', text: 'Das Spiel läuft unverändert weiter.', ok: 'Verwerfen' })) return;
      ph = await post({ op: 'discard' });
      toast('Verworfen – das Spiel läuft unverändert weiter.', 'ok');
    } else if (act === 'phStart' || act === 'phReroll') {
      if (confirm !== ph.confirmText) { toast(`Bitte „${ph.confirmText}“ eintippen.`, 'err'); $('#phConfirm')?.focus(); return; }
      ph = await post({ op: 'start', confirm, mood });
      toast(act === 'phReroll' ? 'Neu gewürfelt – die Simulation läuft.' : 'Die Simulation läuft. Das Spiel läuft so lange normal weiter.', 'info');
    } else if (act === 'phApply') {
      if (confirm !== ph.confirmText) { toast(`Bitte „${ph.confirmText}“ eintippen.`, 'err'); $('#phConfirm')?.focus(); return; }
      if (!await ask({ title: 'Neues Börsenjahr übernehmen?', text: 'Alle Depots starten mit Startkapital, Kurse und Wirtschaft kommen aus der Vorschau. Vorher wird automatisch gesichert.', ok: 'Übernehmen', danger: true })) return;
      const r = await post({ op: 'apply', confirm });
      ph = r;
      toast(`Übernommen – Saison ${r.applied?.season ?? ''} beginnt. Sicherung: ${r.applied?.backup ?? ''}`, 'ok', { ms: 9000 });
      await loadOverview();
      return;
    }
  } catch (e) { toast(e.message, 'err'); }
  await loadPrehistory();
}

// ---------------------------------------------------------------- Sicherungen herunterladen / wiederherstellen
async function downloadBackup(name) {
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
async function restoreBackup(name) {
  if (!await ask({ title: `Sicherung ${name} wiederherstellen?`, text: 'Der aktuelle Spielstand wird vorher gesichert und dann durch diese Sicherung ersetzt. Alle Spieler laden die Seite neu.', typed: 'WIEDERHERSTELLEN', ok: 'Wiederherstellen', danger: true })) return;
  try {
    const r = await api('/api/admin/backups/restore', { method: 'POST', body: { name, confirm: 'WIEDERHERSTELLEN' } });
    toast(`Wiederhergestellt. Vorheriger Stand gesichert als ${r.before}.`, 'ok', { ms: 9000 });
    await loadOverview();
  } catch (e) { toast(e.message, 'err'); }
}

async function tourAction(a, b) {
  if (a === 'tourStart') {
    if (await ask({ title: `„${b.dataset.name}“ jetzt starten?`, text: 'Die Anmeldung wird geschlossen, die Setzliste nach Elo erstellt und die erste Runde gestartet.', ok: 'Starten' })) action('tournament', { value: { op: 'start', id: b.dataset.id } }, 'Turnier gestartet.');
  } else if (a === 'tourCancel') {
    const reason = await ask({ title: `„${b.dataset.name}“ absagen?`, text: 'Laufende Turnier-Battles werden annulliert, alle Teilnehmer benachrichtigt.', input: { label: 'Begründung (optional)', value: 'Von der Spielleitung abgesagt' }, ok: 'Absagen' });
    if (reason !== null) action('tournament', { value: { op: 'cancel', id: b.dataset.id, reason } }, 'Turnier abgesagt.');
  }
}

async function controlAction(a) {
  if (a === 'centralBank') { if (await ask({ title: 'Zinsentscheid jetzt?', text: 'Die Zentralbank tagt sofort.' })) action('centralBank', {}, 'Zentralbank tagt.'); }
  else if (a === 'nextBill') { if (await ask({ title: 'Abstimmung jetzt beenden?', text: 'Die laufende Abstimmung wird sofort ausgezählt; eine neue Vorlage startet.' })) action('nextBill', {}, 'Abstimmung beendet.'); }
  else if (a === 'rivalsRestore') action('rivalsRestore', {}, 'Gelöschte Rivalen werden wieder angelegt.');
  else if (a === 'backup') { const r = await action('backup', {}, 'Sicherung erstellt.'); if (r?.detail?.file) toast(r.detail.file, 'ok', { title: 'Datei' }); }
  else if (a === 'earnings') { const s = $('#earnSym').value; action('earnings', { value: s }, `${s} veröffentlicht Zahlen zum nächsten Handelstag.`); }
  else if (a === 'scenario') {
    const id = $('#scSel').value;
    const sc = ov.scenarios?.[id];
    if (!sc) return;
    if (await ask({ title: `Szenario „${sc.title}“ jetzt anwenden?`, text: `${sc.desc} Ausgangslage (Konjunktur, Stimmung, Haushalt, Sektoren) wird sofort gesetzt; das Drehbuch läuft über den Rest der Saison.`, typed: sc.title, ok: 'Anwenden', danger: true })) action('scenario', { value: id }, `Szenario „${sc.title}“ angewendet.`);
  } else if (a === 'takeover') {
    const target = $('#toTarget').value, bidder = $('#toBidder').value;
    if (bidder && bidder === target) { toast('Ziel und Bieter müssen verschieden sein', 'err'); return; }
    if (await ask({ title: 'Übernahmeangebot auslösen?', text: `${bidder || 'Ein passender Bieter'} bietet für ${target}. Alle Spieler mit ${target}-Aktien werden benachrichtigt.`, ok: 'Auslösen' })) action('takeover', { value: { target, bidder: bidder || undefined } }, `Übernahmeangebot für ${target} veröffentlicht.`);
  } else if (a === 'merger') {
    const target = $('#mgTarget').value, buyer = $('#mgBuyer').value;
    if (buyer && buyer === target) { toast('Ziel und Käufer müssen verschieden sein', 'err'); return; }
    if (await ask({ title: 'Fusion ankündigen?', text: `${buyer || 'Ein passender Käufer'} übernimmt ${target || 'ein passendes Ziel'} per Aktientausch (mit Aufschlag). Hauptversammlung und Vollzug nach den Einstellungen „Abspaltung & Fusion“; die Fusion kann scheitern. Aktionäre beider Seiten werden benachrichtigt.`, ok: 'Ankündigen' })) action('merger', { value: { target: target || undefined, buyer: buyer || undefined } }, 'Fusion angekündigt.');
  } else if (a === 'spinoff') {
    const symbol = $('#spSym').value, name = $('#spName').value.trim(), ratio = Number($('#spRatio').value) || undefined;
    if (await ask({ title: 'Abspaltung ankündigen?', text: `${symbol || 'Ein großer Konzern'} spaltet eine Sparte ab${name ? ` („${name}“)` : ''}. Am Stichtag bekommen alle Aktionäre Aktien der Tochter ins Depot, der Kurs der Mutter sinkt um deren Wert.`, ok: 'Ankündigen' })) {
      if (await action('spinoff', { value: { symbol: symbol || undefined, name: name || undefined, ratio } }, 'Abspaltung angekündigt.')) $('#spName').value = '';
    }
  } else if (a === 'capitalIncrease' || a === 'buyback' || a === 'trial') {
    const sym = $('#corpSym').value;
    const lbl = { capitalIncrease: 'Kapitalerhöhung', buyback: 'Aktienrückkauf', trial: 'Studienankündigung' }[a];
    if (await ask({ title: `${lbl} für ${sym}?`, text: 'Die Meldung wird sofort veröffentlicht und wirkt auf den Kurs.', ok: 'Auslösen' })) action(a, { value: sym }, `${lbl} für ${sym} ausgelöst.`);
  } else if (a === 'oilShock') {
    const v = Number($('#oilSize').value);
    if (!v) { toast('Bitte eine Größe ungleich 0 wählen', 'err'); return; }
    if (await ask({ title: 'Ölschock auslösen?', text: `${v > 0 ? 'Förderkürzung – Öl wird teurer' : 'Förderausweitung – Öl wird billiger'} (Größe ${num(v, 2)}). Wirkt auf Inflation und Energie-, Auto- und Industriewerte.`, ok: 'Auslösen' })) action('oilShock', { value: v }, 'Ölschock ausgelöst.');
  } else if (a === 'delist') {
    const sym = $('#corpSym').value;
    if (await ask({ title: `${sym} von der Börse nehmen?`, text: 'Alle Positionen aller Depots (auch Leerverkäufe, Battle- und Fonds-Depots) werden zum letzten Kurs abgefunden, Orders und Kursalarme gelöscht, Hebelprodukte abgerechnet und die Indizes neu zusammengesetzt. Das lässt sich nicht rückgängig machen.', typed: sym, ok: 'Von der Börse nehmen', danger: true })) action('delist', { value: { symbol: sym } }, `${sym} wurde von der Börse genommen.`);
  } else if (a === 'split') {
    const sym = $('#corpSym').value, ratio = $('#splitRatio').value, mode = $('#splitMode').value;
    const what = ratio === 'auto' ? 'passendes Verhältnis nach Kurs' : `Verhältnis ${ratio}`;
    if (await ask({ title: `Aktiensplit ${sym}?`, text: `${what}. ${mode === 'now' ? 'Bei geschlossener Börse wird sofort umgestellt, während des Handels zum nächsten Handelsbeginn.' : 'Der Split wird angekündigt und wird nach dem Vorlauf wirksam.'} Alle Depots, Orders, Kursalarme, Hebelprodukte und der Kursverlauf werden umgerechnet; der Depotwert bleibt gleich.`, ok: 'Split auslösen' })) action('split', { value: { symbol: sym, ratio, mode } }, `Aktiensplit für ${sym} ${mode === 'now' ? 'ausgelöst' : 'angekündigt'}.`);
  } else if (a === 'agm') {
    const sym = $('#corpSym').value;
    if (await ask({ title: `Hauptversammlung ${sym} einberufen?`, text: 'Die Tagesordnung wird automatisch erstellt; abgestimmt wird bis zum Ende des nächsten Abend- oder Wochenendhandels.', ok: 'Einberufen' })) action('agm', { value: sym }, `Hauptversammlung ${sym} einberufen.`);
  } else if (a === 'gasEvent') {
    if (await ask({ title: 'Gasmarkt-Ereignis auslösen?', text: 'Ein zufälliges fiktives Ereignis (z. B. Kältewelle, Lieferstörung, neues Flüssiggas-Terminal) verschiebt Gaspreis und Speicherfüllstand.', ok: 'Auslösen' })) action('gasEvent', {}, 'Gasmarkt-Ereignis ausgelöst.');
  } else if (a === 'cryptoEvent') {
    if (await ask({ title: 'Krypto-Ereignis auslösen?', text: 'Ein zufälliges fiktives Ereignis (z. B. Hackerangriff, Zulassung, Verbotsdebatte) bewegt WiboCoin deutlich.', ok: 'Auslösen' })) action('cryptoEvent', {}, 'Krypto-Ereignis ausgelöst.');
  } else if (a === 'ipo') {
    const sector = $('#ipoSector').value, name = $('#ipoName').value.trim();
    if (await ask({ title: 'Börsengang ankündigen?', text: `${name || 'Ein neues Unternehmen'} (${sector ? ov.sectors?.[sector] ?? sector : 'Branche automatisch'}) kündigt den Börsengang an. Zeichnungsfrist laut Einstellungen.`, ok: 'Ankündigen' })) {
      if (await action('ipo', { value: { sector: sector || undefined, name: name || undefined } }, 'Börsengang angekündigt.')) $('#ipoName').value = '';
    }
  } else if (a === 'storyRewrite') {
    const sym = $('#styPick')?.value;
    if (sym && await ask({ title: `Geschichte von ${sym} neu schreiben?`, text: 'Die bisherige Firmengeschichte wird ersetzt: sofort eine neue Vorlage, mit Sprachmodell danach eine neue KI-Fassung. Die alte Fassung lässt sich nicht wiederherstellen.', ok: 'Neu schreiben' })) action('story', { value: { symbol: sym } }, `Geschichte von ${sym} wird neu geschrieben.`);
  } else if (a === 'election') {
    if (await ask({ title: 'Wahl jetzt abhalten?', text: 'Die Parlamentswahl wird sofort ausgezählt (Umfragen + Spielerstimmen), Sitze neu verteilt und eine Regierung gebildet. Märkte reagieren auf die Überraschung.', typed: 'WAHL', ok: 'Wahl abhalten', danger: true })) action('election', {}, 'Wahl abgehalten.');
  } else if (a === 'endSeason') {
    if (await ask({ title: `Saison ${ov.season.n} beenden?`, text: 'Alle Depots werden zurückgesetzt, Battles abgebrochen, Rückblicke und Ruhmeshalle erstellt. Das kann nicht rückgängig gemacht werden.', typed: 'SAISON BEENDEN', ok: 'Saison beenden', danger: true })) action('endSeason', {}, 'Neue Saison gestartet.');
  } else if (a === 'news') {
    const title = $('#nTitle').value.trim();
    if (title.length < 5) { toast('Titel zu kurz', 'err'); return; }
    const sectors = $$('[data-sector]').filter((c) => c.checked).map((c) => c.dataset.sector);
    if (await action('news', { value: { title, sentiment: Number($('#nSent').value), sectors } }, 'Meldung veröffentlicht.')) $('#nTitle').value = '';
  } else if (a === 'updateCheck') {
    try { await api('/api/admin/updatecheck', { method: 'POST' }); await loadOverview(); toast('Update-Prüfung abgeschlossen.', 'ok'); } catch (e) { toast(e.message, 'err'); }
  } else if (a === 'newsTest') {
    const title = $('#ntTitle').value.trim();
    if (!title) return;
    $('#ntOut').innerHTML = '<p class="muted small">Werte aus …</p>';
    try {
      const r = await api('/api/admin/newstest', { method: 'POST', body: { title } });
      $('#ntOut').innerHTML = `<div class="grid2">${analysisBox('Regelwerk', r.rules)}${r.llm ? analysisBox(`Sprachmodell (${num(r.llmMs / 1000, 1)} s)`, r.llm) : r.llmError ? `<div><h4 class="h4">Sprachmodell</h4><p class="down small">Fehler: ${esc(r.llmError)} – im Spiel gilt dann das Regelwerk.</p></div>` : `<div><h4 class="h4">Sprachmodell</h4><p class="muted small">Nicht eingerichtet (${goSet('news', 'Einstellungen → KI-Auswertung')}).</p></div>`}</div>`;
    } catch (e) { $('#ntOut').innerHTML = ''; toast(e.message, 'err'); }
  } else if (a === 'broadcast') {
    const text = $('#bcText').value.trim();
    if (!text) return;
    if (await action('broadcast', { value: text }, 'Durchsage gesendet.')) $('#bcText').value = '';
  }
}

// ================================================================ Moderation & Protokoll
// Gemeldete Nachrichten zwischen Spielern (privat – nur gemeldete sind hier sichtbar, mit etwas Kontext)
let dmReports = null;
async function loadDmReports() {
  try { dmReports = (await api('/api/admin/dmreports')).list; } catch (e) { dmReports = []; toast(e.message, 'err'); }
  const box = $('#dmReports');
  if (box) box.innerHTML = dmReportsHtml();
}
function dmReportsHtml() {
  if (!dmReports) return '<p class="muted pad">Lade …</p>';
  if (!dmReports.length) return '<p class="muted pad">Keine offenen Meldungen.</p>';
  return dmReports.map((r) => `<div class="dmr">
    <p class="small"><b>${esc(r.reporter)}</b> meldet eine Nachricht von <b>${esc(r.sender ?? '–')}</b> an ${esc(r.recipient ?? '–')} · ${when(r.ts)}${r.reason ? ` · Grund: ${esc(r.reason)}` : ''}${r.senderMuted ? ' · <span class="down">Absender ist stummgeschaltet</span>' : ''}</p>
    <ol class="dmr-ctx">${r.context.map((c) => `<li class="${c.reported ? 'hit' : ''}${c.deleted ? ' gone' : ''}"><span class="muted small">${when(c.ts)} · ${esc(c.from)}</span><span>${esc(c.text)}</span></li>`).join('')}</ol>
    <div class="btn-row"><button type="button" class="btn ghost small" data-a="dmr" data-op="dismiss" data-id="${int(r.id)}">Unbedenklich</button>
      <button type="button" class="btn sell small" data-a="dmr" data-op="delete" data-id="${int(r.id)}">Nachricht löschen</button>
      <button type="button" class="btn sell small" data-a="dmr" data-op="mute" data-id="${int(r.id)}">Löschen + 24 h stummschalten</button></div></div>`).join('');
}

function moderationHtml() {
  if (!dmReports) setTimeout(loadDmReports, 0);
  setTimeout(loadLettersAdmin, 0);
  return `${lettersAdminCard}<div class="card"><h2 class="card-h">Gemeldete Nachrichten <button type="button" class="btn ghost small" data-a="dmrReload">Neu laden</button></h2><div class="body" id="dmReports">${dmReportsHtml()}</div></div>
  <div class="card"><h2 class="card-h">Neueste Kommentare</h2><div class="body flush scroll-x">
    ${ov.comments.length ? `<table><thead><tr><th>Zeit</th><th>Spieler</th><th>Thema</th><th>Text</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
      ${ov.comments.map((c) => `<tr><td>${when(c.ts)}</td><td>${esc(c.name)}</td><td>${esc(c.target)}</td><td>${esc(c.text)}</td><td><button type="button" class="btn sell small" data-a="deleteComment" data-id="${esc(c.id)}" data-name="${esc(c.name)}">Löschen</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted pad">Keine Kommentare.</p>'}
  </div></div>
  <div class="card"><h2 class="card-h">Börsenaufsicht (WiBaFin) – Verfahren</h2><div class="body flush scroll-x">
    ${ov.cases.length ? `<table><thead><tr><th>Zeit</th><th>Spieler</th><th>Verstoß</th><th>Details</th><th class="num">Bußgeld</th></tr></thead><tbody>
      ${ov.cases.map((c) => `<tr><td>${when(c.ts)}</td><td>${esc(c.name)}</td><td>${esc(c.text)}</td><td class="small">${esc(c.detail)}</td><td class="num">${c.fine ? eur(c.fine) : 'Verwarnung'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted pad">Keine Verfahren.</p>'}
  </div></div>`;
}

async function logHtml() {
  let audit = [];
  try { audit = await api('/api/admin/audit'); } catch (e) { toast(e.message, 'err'); }
  const fmtDetail = (d) => { try { const o = JSON.parse(d); return Object.entries(o).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · '); } catch { return d; } };
  return `<div class="grid2">
    <div class="card"><h2 class="card-h">Sicherungen <button type="button" class="btn ghost small" data-a="backup">Jetzt sichern</button></h2><div class="body">
      ${(ov.backupList ?? []).length ? `<ul class="plain bk-list">${ov.backupList.map((b) => `<li><span class="num">${esc(b.name)}</span> <span class="muted small">${when(b.ts)} · ${num(b.size / 1e6, 1)} MB</span>
        <span class="row-actions"><button type="button" class="btn ghost small" data-a="bkDownload" data-name="${esc(b.name)}">${icon('doc')} Herunterladen</button><button type="button" class="btn sell small" data-a="bkRestore" data-name="${esc(b.name)}">Wiederherstellen …</button></span></li>`).join('')}</ul>` : '<p class="muted">Noch keine Sicherungen.</p>'}
      <p class="muted small">Sicherungen liegen im Datenverzeichnis des Servers (Ordner „backups“). Automatisch nach jedem Handelsschluss (die letzten sieben); Sicherungen vor dem Neuaufsetzen der Börse werden getrennt aufbewahrt (die letzten drei), ebenso die Sicherungen unmittelbar vor Updates („vor-update“, siehe Karte „Update“).</p></div></div>
    <div class="card"><h2 class="card-h">Testmail</h2><div class="body"><div class="inline-form"><label class="sr" for="testTo2">Empfänger</label><input id="testTo2" type="email" placeholder="Empfänger (leer = eigene Adresse)"><button type="button" class="btn ghost" data-a="testmail2">Senden</button></div>
      <p class="muted small">E-Mail-Versand ist ${ov.mailEnabled ? 'eingerichtet' : 'nicht eingerichtet (SMTP unter Einstellungen)'}.</p></div></div></div>
    <div class="card"><h2 class="card-h">Update ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${updHtml()}</div></div>
    <div class="card"><h2 class="card-h">Sicherung außer Haus ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${sysBackupHtml()}</div></div>
    <div class="card"><h2 class="card-h">Ausfall-Meldungen ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${sysAlertsHtml()}</div></div>
    <div class="card"><h2 class="card-h">Datenpflege ${goSet('upkeep', 'Einstellungen')}</h2><div class="body">${upkeepHtml()}</div></div>
    <div class="card"><h2 class="card-h">Audit-Log</h2><div class="body flush scroll-x">
      ${audit.length ? `<table><thead><tr><th>Zeit</th><th>Wer</th><th>Aktion</th><th>Details</th></tr></thead><tbody>${audit.map((a) => `<tr><td>${when(a.ts)}</td><td>${esc(a.actor)}</td><td>${esc(a.action)}</td><td class="small">${esc(fmtDetail(a.detail))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted pad">Leer.</p>'}
    </div></div>`;
}

async function sendTestMail(input, kind) {
  if (set && Object.keys(diffSettings().patch.smtp ?? {}).length) { toast('Bitte zuerst die geänderten E-Mail-Einstellungen speichern – getestet werden die gespeicherten.', 'info'); return; }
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
async function loadBugs() {
  try { bugs = await api('/api/admin/bugs'); } catch (e) { toast(e.message, 'err'); bugs = { list: [], mailEnabled: false }; }
  const open = bugs.list.filter((b) => !b.done).length;
  const c = $('#bugCount'); if (c) { c.hidden = !open; c.textContent = String(open); }
  if (sec === 'bugs') $('#sec-bugs').innerHTML = bugsHtml();
}
function bugsHtml() {
  if (!bugs) return '<p class="muted">Lade …</p>';
  const mail = bugs.mailEnabled ? `<p class="muted small">Neue Berichte werden zusätzlich per E-Mail verschickt (Empfänger: ${goSet('mail', 'Einstellungen → E-Mail')} → „Fehlerberichte an“, sonst alle Admins mit E-Mail-Adresse).</p>`
    : `<p class="small"><b>E-Mail ist nicht eingerichtet</b> – Berichte erscheinen nur hier. SMTP unter ${goSet('mail', 'Einstellungen → E-Mail')} eintragen.</p>`;
  return `<div class="card"><h2 class="card-h">Fehlerberichte <button type="button" class="btn ghost small" data-a="bugReload">Aktualisieren</button></h2><div class="body">${mail}
    ${bugs.list.length ? `<div class="scroll-x"><table><thead><tr><th>Zeit</th><th>Art</th><th>Von</th><th>Beschreibung</th><th class="num">Fehler</th><th>Status</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
      ${bugs.list.map((b) => `<tr class="${b.done ? 'muted' : ''}"><td>${when(b.ts)}</td><td>${esc(b.kindLabel)}</td><td>${esc(b.player ?? '–')}</td><td>${esc(b.text.slice(0, 120))}${b.text.length > 120 ? ' …' : ''}${b.screenshot ? ` ${icon('image', { label: 'mit Screenshot' })}` : ''}</td>
        <td class="num">${int(b.errors)}</td><td>${b.done ? 'erledigt' : 'offen'}${b.mailed ? ` · ${icon('mail', { label: 'per E-Mail gemeldet' })}` : ''}</td>
        <td><button type="button" class="btn small" data-a="bugShow" data-id="${esc(b.id)}">Ansehen</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Keine Fehlerberichte – sehr gut!</p>'}
  </div></div>`;
}
async function showBug(id) {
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

// ---------------------------------------------------------------- Bot-Erkennung
let bots = null;
let agentKeys = null;   // KI-Agenten (MCP): aktive Schlüssel
const BOT_LEVEL = { verdacht: '<span class="badge-s short">Verdacht</span>', auffaellig: '<span class="badge-s halt">auffällig</span>', ok: '<span class="badge-s">unauffällig</span>' };
async function loadBots() {
  try { bots = await api('/api/admin/bots'); } catch (e) { toast(e.message, 'err'); bots = { list: [], log: [] }; }
  try { agentKeys = await api('/api/admin/keys'); } catch { agentKeys = null; }
  const n = bots.list.filter((b) => b.level === 'verdacht' && !b.ok && !b.banned).length;
  const c = $('#botCount'); if (c) { c.hidden = !n; c.textContent = String(n); }
  if (sec === 'bots') $('#sec-bots').innerHTML = botsHtml();
}
function botsHtml() {
  if (!bots) return '<p class="muted">Lade …</p>';
  const ACT = { melden: 'nur melden', pruefen: 'Menschen-Bestätigung verlangen', bremsen: 'bremsen', pausieren: 'Handel pausieren' };
  const head = bots.enabled
    ? `<p class="small">Aktiv · Verdacht ab <b>${int(bots.threshold)}</b> Punkten · Maßnahme: <b>${esc(ACT[bots.action] ?? bots.action)}</b> (änderbar unter ${goSet('safety', 'Einstellungen → Bot-Erkennung')}). Punkte klingen mit einer Halbwertszeit von 24 Stunden ab. Computergesteuerte Rivalen sind ausgenommen.</p>`
    : `<p class="small"><b>Die Bot-Erkennung ist ausgeschaltet</b> (${goSet('safety', 'Einstellungen → Bot-Erkennung')}).</p>`;
  const rows = bots.list.map((b) => `<tr><td><b>${esc(b.name)}</b>${b.banned ? ' <span class="badge-s short">gesperrt</span>' : ''}${b.online ? ' <span class="online">●</span>' : ''}</td>
    <td class="num">${int(b.score)}</td><td>${b.ok ? '<span class="badge-s earn">unbedenklich</span>' : BOT_LEVEL[b.level] ?? ''}</td>
    <td class="small">${(b.signals ?? []).map((s) => `${esc(s.label)} <span class="muted">(${int(s.pts)} P.${s.detail ? `, ${esc(s.detail)}` : ''})</span>`).join('<br>') || '–'}</td>
    <td><div class="row-actions">
      ${b.ok ? `<button type="button" class="btn ghost small" data-a="botWatch" data-id="${esc(b.id)}">Wieder prüfen</button>` : `<button type="button" class="btn ghost small" data-a="botOk" data-id="${esc(b.id)}" data-name="${esc(b.name)}">Unbedenklich</button>`}
      <button type="button" class="btn ghost small" data-a="botReset" data-id="${esc(b.id)}">Punkte zurücksetzen</button>
      ${b.banned ? '' : `<button type="button" class="btn sell small" data-p="ban" data-id="${esc(b.id)}" data-name="${esc(b.name)}">Sperren</button>`}
    </div></td></tr>`).join('');
  return `${agentKeysHtml()}<div class="card"><h2 class="card-h">Bot-Erkennung <button type="button" class="btn ghost small" data-a="botReload">Aktualisieren</button></h2><div class="body">${head}
    ${bots.list.length ? `<div class="scroll-x"><table><thead><tr><th>Spieler</th><th class="num">Punkte</th><th>Stufe</th><th>Auffälligkeiten</th><th>Aktionen</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">Keine auffälligen Konten.</p>'}
    </div></div>
    ${multiHtml()}
    <div class="card"><h2 class="card-h">Letzte Meldungen</h2><div class="body">${(bots.log ?? []).map((e) => `<p class="small">${when(e.ts)} – <b>${esc(e.name)}</b> (${int(e.score)} P.): ${esc(e.signals.join(' · '))}</p>`).join('') || '<p class="muted">Keine.</p>'}</div></div>
    <div class="card"><h2 class="card-h">Woran Bots erkannt werden</h2><div class="body small"><ul>${Object.values(bots.signals ?? {}).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <p class="muted">Einzelne Signale reichen nicht für einen Verdacht – erst mehrere zusammen. Wer die Menschen-Bestätigung besteht, verliert den Großteil der Punkte.</p></div></div>`;
}
/** KI-Agenten (MCP): aktive Zugangsschlüssel aller Spieler, Widerrufen */
function agentKeysHtml() {
  const k = agentKeys;
  if (!k) return '';
  const state = !k.enabled ? '<span class="badge-s">aus</span>' : k.trade ? '<span class="badge-s div">Lesen + Handeln</span>' : '<span class="badge-s halt">nur Lesen</span>';
  const rows = k.list.map((x) => `<tr><td><b>${esc(x.player)}</b>${x.banned ? ' <span class="badge-s short">gesperrt</span>' : ''}${x.agent ? ` <span class="agent-badge" title="Kennzeichen „Agent“ in der Rangliste">${icon('chip')}<span>Agent</span></span>` : ''}</td>
    <td>${esc(x.name)}<small class="block muted"><code>${esc(x.prefix)}…</code> · erstellt ${dateY(x.created)}</small></td>
    <td><span class="badge-s ${x.scope === 'trade' ? 'halt' : ''}">${esc(x.scopeLabel)}</span></td>
    <td class="small">${x.lastUsed ? ago(x.lastUsed) : 'nie'}</td><td class="num">${int(x.calls)}</td><td class="num">${int(x.orders)}</td><td class="num">${int(x.sessions)}</td>
    <td><button type="button" class="btn sell small" data-a="keyRevoke" data-id="${esc(x.id)}" data-name="${esc(x.name)}" data-player="${esc(x.player)}">Widerrufen</button></td></tr>`).join('');
  return `<div class="card" id="agentKeysAdmin"><h2 class="card-h">${icon('chip')} KI-Agenten (MCP) ${state}</h2><div class="body">
    <p class="small">Spieler können im Profil Zugangsschlüssel für KI-Agenten erzeugen (Endpunkt <code>/mcp</code>). Je Schlüssel höchstens <b>${int(k.rateLimit)}</b> Aufrufe und <b>${int(k.orderLimit)}</b> Orders pro Minute;
      erlaubte Browser-Origins: ${k.origins.length ? k.origins.map((o) => `<code>${esc(o)}</code>`).join(', ') : 'keine (nur Programme und Kommandozeile)'} (${goSet('safety', 'Einstellungen → KI-Agenten')}).
      MCP-Aufrufe bekommen keine Bot-Punkte und keine Menschen-Bestätigung – sie sind erklärte Automatisierung und in der Rangliste als „Agent“ gekennzeichnet. Jede Order über MCP steht im Protokoll.</p>
    ${k.list.length ? `<div class="scroll-x"><table><thead><tr><th>Spieler</th><th>Schlüssel</th><th>Umfang</th><th>Zuletzt benutzt</th><th class="num">Aufrufe</th><th class="num">Orders</th><th class="num">Sitzungen</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">Keine aktiven Schlüssel.</p>'}
  </div></div>`;
}
async function keyRevoke(a) {
  if (!(await ask({ title: `Schlüssel „${a.dataset.name}“ von ${a.dataset.player} widerrufen?`, text: 'Der Agent verliert sofort den Zugang. Der Spieler wird benachrichtigt.', ok: 'Widerrufen', danger: true }))) return;
  try { await api(`/api/admin/keys/${encodeURIComponent(a.dataset.id)}/revoke`, { method: 'POST', body: {} }); toast('Schlüssel widerrufen.', 'ok'); loadBots(); } catch (e) { toast(e.message, 'err'); }
}
async function botAction(a) {
  const id = a.dataset.id;
  if (a.dataset.a === 'botOk' && !await ask({ title: `${a.dataset.name} als unbedenklich markieren?`, text: 'Das Konto wird von der Bot-Erkennung ausgenommen (z. B. für erlaubte Test-Skripte).', ok: 'Markieren' })) return;
  try { await api(`/api/admin/bots/${encodeURIComponent(id)}`, { method: 'POST', body: { action: a.dataset.a } }); toast('Gespeichert.', 'ok'); loadBots(); } catch (e) { toast(e.message, 'err'); }
}

async function render() {
  if (!$(`#sec-${sec}`)) sec = 'overview';
  for (const s of $$('.asec')) s.hidden = s.id !== `sec-${sec}`;
  for (const b of $$('#aNav [data-sec]')) { if (b.dataset.sec === sec) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  const el = $(`#sec-${sec}`);
  if (!ov) return;
  if (sec === 'overview') el.innerHTML = overviewHtml();
  else if (sec === 'settings') { if (!set) { el.innerHTML = '<p class="muted">Lade …</p>'; loadSettings(); return; } el.innerHTML = settingsHtml(); applySetView(); updateCatCounts(); updatePresetHint(); loadEnergyStatus(); loadUpkeep(); loadSysBackup(); loadSysAlerts(); loadUpd(); if (set.values.news?.llmUrl) loadLlmModels(true); }
  else if (sec === 'players') { const had = document.activeElement?.id === 'pFilter'; el.innerHTML = invitesAdminHtml() + playersHtml(); if (had) { const i = $('#pFilter'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } if (!inv) loadInvites(); }
  else if (sec === 'control') { el.innerHTML = controlHtml(); loadTours(); loadEvtAdmin(); loadPrehistory(); loadMarks(); }
  else if (sec === 'moderation') el.innerHTML = moderationHtml();
  else if (sec === 'log') { el.innerHTML = await logHtml(); loadUpkeep(); loadSysBackup(); loadSysAlerts(); loadUpd(); }
  else if (sec === 'bugs') { el.innerHTML = bugsHtml(); loadBugs(); }
  else if (sec === 'bots') { el.innerHTML = botsHtml(); loadBots(); loadMulti(); }
  else if (sec === 'ki') { el.innerHTML = opsHtml(); loadOps(); }
  else if (sec === 'data') { el.innerHTML = dataHtml(); loadData(); }
}

document.addEventListener('click', async (e) => {
  const th = e.target.closest('[data-act="theme"]');
  if (th) { setTheme(th.dataset.mode); return; }
  const n = e.target.closest('#aNav [data-sec]');
  if (n) { sec = n.dataset.sec; if (sec === 'settings') set = null; render(); return; }
  const go = e.target.closest('[data-goto]');   // Querverweis, z. B. „Einstellungen → Rivalen“
  if (go) { sec = go.dataset.goto; if (go.dataset.gocat) { setCat = go.dataset.gocat; setQuery = ''; } if (sec === 'settings') set = null; render(); window.scrollTo(0, 0); return; }
  const sc = e.target.closest('[data-setcat]');
  if (sc) { setCat = sc.dataset.setcat; setQuery = ''; const q = $('#setSearch'); if (q) q.value = ''; localStorage.setItem('wibo.admin.setCat', setCat); applySetView(); if ($('.set-layout').getBoundingClientRect().top < 0) window.scrollTo(0, 0); return; }
  const st = e.target.closest('[data-subtab]');
  if (st) { setSubtab(st.dataset.group, st.dataset.subtab); return; }
  const p = e.target.closest('[data-p]');
  if (p) { playerAction(p); return; }
  const a = e.target.closest('[data-a]');
  if (!a) return;
  const act = a.dataset.a;
  if (act.startsWith('ops')) { opsClick(act, a); return; }
  if (act === 'saveSettings') saveSettings();
  else if (act === 'resetSettings') render();
  else if (act === 'bugReload') loadBugs();
  else if (act === 'dmrReload') { dmReports = null; loadDmReports(); }
  else if (act === 'dmr') {
    try { await api(`/api/admin/dmreports/${encodeURIComponent(a.dataset.id)}`, { method: 'POST', body: { action: a.dataset.op } }); toast({ dismiss: 'Als unbedenklich erledigt.', delete: 'Nachricht gelöscht.', mute: 'Nachricht gelöscht, Absender 24 h stummgeschaltet.' }[a.dataset.op], 'ok'); loadDmReports(); } catch (err) { toast(err.message, 'err'); }
  }
  else if (act === 'botReload') loadBots();
  else if (['botOk', 'botWatch', 'botReset'].includes(act)) botAction(a);
  else if (act === 'keyRevoke') keyRevoke(a);
  else if (act === 'bugShow') showBug(a.dataset.id);
  else if (act === 'goPlayers') { sec = 'players'; render(); }
  else if (act === 'invRevoke') {
    if (!(await ask({ title: 'Code widerrufen?', text: `Mit ${a.dataset.code} kann sich danach niemand mehr registrieren. Bereits angelegte Konten bleiben.`, ok: 'Widerrufen', danger: true }))) return;
    try { inv = await api('/api/admin/invites', { method: 'POST', body: { op: 'revoke', code: a.dataset.code } }); toast('Code widerrufen.', 'ok'); $('#invAdmin').outerHTML = invitesAdminHtml(); } catch (err) { toast(err.message, 'err'); }
  }
  else if (act === 'mailPreset') {
    const p = MAIL_PRESETS[a.dataset.k];
    for (const [k, v] of Object.entries(p)) { const el = $(`#s-smtp-${k}`); if (el) { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); } }
    toast(`Vorlage ${a.dataset.k} eingetragen – Benutzer und Passwort ergänzen, dann speichern.`, 'info');
  }
  else if (act === 'llmModels') loadLlmModels();
  else if (act === 'feedCheck') feedCheck(a.dataset.scope === 'all');
  else if (act === 'feedAdd') feedAdd();
  else if (act === 'feedRemove') feedRemove(a.dataset.url);
  else if (act === 'feedRecommended') feedRecommended();
  else if (act === 'testmail') sendTestMail($('#testTo'), a.dataset.kind);
  else if (act === 'energyFetch') energyFetch();
  else if (act === 'energyStatus') loadEnergyStatus();
  else if (act === 'upkeepRun') upkeepRun();
  else if (act === 'upkeepStatus') loadUpkeep();
  else if (act.startsWith('sysBk')) sysBackupAction(act);
  else if (act.startsWith('sysAl')) sysAlertsAction(act);
  else if (/^upd(Now|Rollback|Cancel|Status)$/.test(act)) updAction(act);
  else if (act.startsWith('guard')) multiAction(act, a);
  else if (act === 'testmail2') sendTestMail($('#testTo2'));
  else if (act === 'tourStart' || act === 'tourCancel') tourAction(act, a);
  else if (act === 'markPick') markPick(a.dataset.sym);
  else if (['phStart', 'phReroll', 'phApply', 'phDiscard'].includes(act)) phAction(act);
  else if (act === 'bkDownload') downloadBackup(a.dataset.name);
  else if (act === 'bkRestore') restoreBackup(a.dataset.name);
  else if (act === 'deleteComment') { if (await ask({ title: 'Kommentar löschen?', text: `Kommentar von ${a.dataset.name} wird für alle entfernt.`, ok: 'Löschen', danger: true })) action('deleteComment', { value: Number(a.dataset.id) }, 'Kommentar gelöscht.'); }
  else controlAction(act);
});
document.addEventListener('submit', async (e) => {
  if (opsSubmit(e)) return;
  if (e.target.id === 'invCodeForm') {
    e.preventDefault();
    try {
      inv = await api('/api/admin/invites', { method: 'POST', body: { op: 'create', uses: Number($('#invUses').value), note: $('#invNote').value.trim() } });
      toast(`Code ${inv.codes[0]?.code ?? ''} erzeugt.`, 'ok');
      $('#invAdmin').outerHTML = invitesAdminHtml();
    } catch (err) { toast(err.message, 'err'); }
    return;
  }
  if (e.target.id !== 'tourForm') return;
  e.preventDefault();
  const end = new Date($('#tEnd').value).getTime();
  if (!Number.isFinite(end)) { toast('Bitte einen Anmeldeschluss wählen', 'err'); return; }
  action('tournament', { value: { op: 'create', name: $('#tName').value.trim(), size: Number($('#tSize').value), mode: $('#tMode').value, durationMin: Number($('#tDur').value), signupEndsAt: end } }, 'Turnier angelegt.');
});
document.addEventListener('input', (e) => {
  if (opsInput(e)) return;
  if (e.target.id === 'pFilter') { filter = e.target.value; render(); }
  else if (e.target.id === 'nSent') $('#nSentV').textContent = num(Number(e.target.value), 1);
  else if (e.target.id === 'oilSize') { const v = Number(e.target.value); $('#oilSizeV').textContent = `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v), 2)}`; }
  else if (e.target.id === 'scSel') $('#scDesc').textContent = ov.scenarios?.[e.target.value]?.desc ?? '';
  else if (e.target.id === 'setSearch') { setQuery = e.target.value; applySetView(); }
  else if (e.target.closest('#sec-settings [data-key]')) {
    const { changed } = diffSettings();
    const lbl = $('#setChanged');
    lbl.textContent = changed.length ? `${changed.length} ${changed.length === 1 ? 'Änderung' : 'Änderungen'} – noch nicht gespeichert` : 'Keine Änderungen.';
    lbl.title = changed.join('\n');
    lbl.classList.toggle('gold-t', changed.length > 0);
    updateCatCounts();
    if (e.target.id === 's-game-timeMode') updatePresetHint();
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'llmModelSel' && e.target.value) { const inp = $('#s-news-llmModel'); inp.value = e.target.value; inp.dispatchEvent(new Event('input', { bubbles: true })); return; }
  if (e.target.closest('#sec-settings [data-key]')) e.target.dispatchEvent(new Event('input', { bubbles: true })); });

initTheme();
initVersion();
initOps(() => sec === 'ki');
initDataAdmin();
initEvtAdmin();
initLettersAdmin();
// Abmelden direkt aus dem Admin-Bereich: Sitzung beenden, zurück zur Startseite
$('#aLogout')?.addEventListener('click', async () => {
  try { await api('/api/logout', { method: 'POST', feedback: false }); } catch { /* egal */ }
  setToken(null);
  location.href = '/';
});
async function main() {
  const gate = (html) => { $('#aGate').hidden = false; $('#aGateBody').innerHTML = html; for (const s of $$('.asec')) s.hidden = true; };
  if (!getToken()) { gate('<p>Bitte zuerst <a href="/">im Spiel anmelden</a>. Danach ist dieser Bereich für Admins erreichbar.</p>'); return; }
  try {
    await loadOverview();
    loadBugs();
    loadBots();
    try { const me = await api('/api/action/me', { method: 'POST', body: {} }); $('#aWho').textContent = `Angemeldet als ${me.profile?.name ?? 'Admin'}`; } catch { $('#aWho').textContent = 'Angemeldet als Admin'; }
  } catch (e) {
    gate(`<p>${esc(e.message)}.</p><p>Nur Admins haben Zugriff. Gibt es noch keinen Admin, kannst du im Spiel unter <b>Profil → Admin einrichten</b> den Einrichtungscode aus dem Server-Log eingeben.</p><p><a class="btn" href="/">Zum Spiel</a></p>`);
    return;
  }
  setInterval(() => { if (sec === 'overview') loadOverview().catch(() => {}); }, 15_000);
}
main();
