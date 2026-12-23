// Admin-Bereich „Einstellungen“: Formular aus dem Schema (nach Themen), Suche, Speichern, Mail-Vorlagen,
// Sprachmodell-Auswahl, Nachrichtenquellen, Energiedaten und Datenpflege.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, $$, int, num, when, plural } from './util.js';
import { icon } from './icons.js';
import { sysBackupHtml } from './sysbackup.js';
import { sysAlertsHtml } from './syswatch.js';
import { updHtml } from './adminupd.js';
import { A, render } from './adminbase.js';
import { fold } from './adminhead.js';
import { TOPIC_NAMES } from './admincontrol.js';

// ================================================================ Einstellungen
// Modelle des eingetragenen Sprachmodell-Servers abfragen und zur Auswahl anbieten (Endpunkt/Schlüssel auch ungespeichert)
export async function loadLlmModels(quiet = false) {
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

export async function loadSettings() { A.set = await api('/api/admin/settings'); render(); }

export const MAIL_PRESETS = {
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
  const extra = '';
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
  ['market', 'Markt & Handel', 'chart-up', ['Markt', 'Märkte', 'Märkte: KI-Texte', 'Zwischenkurse für die Anzeige', 'Gebühren & Orders', 'Leerverkauf & Margin', 'Steuern']],
  ['corp', 'Unternehmen', 'briefcase', ['Börsengänge', 'Spielerfirmen', 'Spielerfirmen: Steuerung', 'Spielerfirmen: Finanzierung', 'Spielerfirmen: Tiefe', 'Spielerfirmen: Lieferkette', 'Spielerfirmen: Kommunikation', 'Spielerfirmen: KI-Texte', 'Abspaltung & Fusion', 'Unternehmen: Produkte, Zukäufe & Meldungen', 'Unternehmen: Strategie & Vorstand', 'Unternehmen: Prognosen & Wettbewerb', 'Unternehmen: Konferenz, Insider & Leerverkäufer', 'Aktiensplit', 'Hauptversammlungen', 'Beteiligungen', 'Börsenrückzug']],
  ['politics', 'Politik & Wirtschaft', 'scales', ['Politik', 'Politik: KI-Texte', 'Wirtschaft & Szenarien', 'Bevölkerung']],
  ['players', 'Spieler & Gemeinschaft', 'users', ['Spieler & Saison', 'Karriere', 'Analysen & Tippspiel', 'Clans & Fonds', 'Battles', 'Turniere', 'Spieler: KI-Texte']],
  ['unlock', 'Freischaltungen', 'key', ['Freischaltungen']],
  ['rivals', 'Rivalen', 'swords', ['Rivalen']],
  ['safety', 'Aufsicht & Sicherheit', 'shield', ['Börsenaufsicht', 'Bot-Erkennung', 'KI-Agenten (MCP)', 'Mehrfachkonten', 'Eigene Bilder']],
  ['news', 'Nachrichten & KI', 'news', ['Nachrichten', 'KI-Auswertung', 'KI-Funktionen', 'KI-Stil', 'Bildmodell']],
  ['energy', 'Energiedaten', 'bolt', ['Energiedaten']],
  ['mail', 'E-Mail', 'mail', ['E-Mail']],
  ['upkeep', 'Datenpflege & Betrieb', 'archive', ['Datenpflege', 'Sicherung außer Haus', 'Ausfall-Meldungen', 'Netz', 'Update-Fenster', 'Push-Benachrichtigungen' /* Team App */, 'reMarkable']],
  ['privacy', 'Datenschutz & Statistik', 'lock', ['Datenschutz & Statistik', 'Umfrage am Saisonende']],
];

/** Querverweis als Link-Knopf, z. B. goSet('mail', 'Einstellungen → E-Mail') */
export const goSet = (cat, label) => `<button type="button" class="link-btn" data-goto="settings" data-gocat="${cat}">${esc(label)}</button>`;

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
  const P = e.power, G = e.gas, St = e.storageRaw ?? null;   // Rohdaten der Quelle (das Spiel zeigt die angeglichene Zahl)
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
      ${St ? `<dt>Gasspeicher (Messwert)</dt><dd>${num(St.now, 1)} % (${esc(St.refLabel ?? '')} ${num(St.ref, 1)}, ${enSign(St.dev, 1, ' Pp.')})</dd>` : '<dt>Speicher</dt><dd class="muted">keine Daten</dd>'}
      <dt>Komponenten</dt><dd class="small">${z || '–'}</dd>
      <dt>Stärkste Wirkung</dt><dd class="small">${e.top?.length ? e.top.map((t) => `${esc(t.symbol)} ${enSign(t.pct, 1)}`).join(' · ') : 'keine'}</dd>
      <dt>Ziel je Branche</dt><dd class="small">${e.goals?.length ? e.goals.map((t) => `${esc(t.name)} ${enSign(t.pct, 1)}`).join(' · ') : 'neutral'}</dd>
      ${e.lastNews ? `<dt>Letzte Meldung</dt><dd class="small">${e.lastNews.at ? when(e.lastNews.at) : '–'}</dd>` : ''}
    </dl>`;
}
export async function loadEnergyStatus() {
  try { enStatus = await api('/api/admin/energy'); enErr = ''; } catch (err) { enErr = err.message; }
  const el = $('#enStatus');
  if (el) el.innerHTML = energyStatusBody();
}
export async function energyFetch() {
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
export function upkeepHtml() { return `<div class="uk-status" id="ukStatus">${upkeepBody()}</div>`; }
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
    ${fold('ukTables', `Größte Tabellen <small class="muted">(${int(u.tables.length)})</small>`, `<div class="scroll-x"><table class="small uk-tables"><thead><tr><th>Tabelle</th><th class="num">Zeilen</th><th class="num">Größe</th><th class="uk-bar-h"><span class="sr">Anteil</span></th></tr></thead><tbody>
      ${u.tables.map((t) => `<tr><td>${esc(UK_TABLES[t.name] ?? t.name)} <span class="muted">${esc(t.name)}</span></td><td class="num">${int(t.rows)}</td><td class="num">${t.bytes === null ? '–' : mb(t.bytes)}</td><td class="uk-bar-c"><span class="uk-bar" style="width:${Math.round(((t.bytes ?? 0) / max) * 100)}%"></span></td></tr>`).join('')}</tbody></table></div>`)}
    ${fold('ukHelp', 'Was die Datenpflege löscht', '<p class="muted small">Journale, Steuer, Ranglisten und Erfolge der Spieler werden nie gelöscht. Die Datenpflege läuft nur bei geschlossener Börse und nie während einer Sicherung.</p>')}`;
}
export async function loadUpkeep() {
  try { ukStatus = await api('/api/admin/upkeep'); ukErr = ''; } catch (err) { ukErr = err.message; }
  for (const el of $$('.uk-status')) el.innerHTML = upkeepBody();
}
export async function upkeepRun() {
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
  if (g === 'Zeit') return calendarHtml();
  if (g === 'Energiedaten') return energyStatusHtml();
  if (g === 'Datenpflege') return upkeepHtml();
  if (g === 'Sicherung außer Haus') return sysBackupHtml();
  if (g === 'Ausfall-Meldungen') return sysAlertsHtml();
  if (g === 'Update-Fenster') return updHtml();
  if (g === 'Mehrfachkonten') return '<p class="small muted" style="margin-top:8px">Auffällige Kontenpaare: <button type="button" class="link-btn" data-goto="bots">Bot-Erkennung &amp; Agenten → Mehrfachkonten</button>.</p>';
  if (g === 'KI-Funktionen') return '<p class="small muted" style="margin-top:8px">Status, Verbindungstest und Admin-Helfer: <button type="button" class="link-btn" data-goto="ki">KI-Leitstand</button>. Ohne Sprachmodell laufen alle Funktionen mit Vorlagen.</p>';
  if (g === 'KI-Stil') return '<p class="small muted" style="margin-top:8px">Übersichtlicher als Tabelle je Textart: <button type="button" class="link-btn" data-goto="ki">KI-Leitstand → Ton und Länge</button>.</p>';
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

// Herkunft der Region (newsanalysis.js resolveRegion): Schlagwort > Sprachmodell > Standardregion der Quelle > Inland
const REGION_BY = { wort: 'Schlagwort', llm: 'Sprachmodell', quelle: 'Quelle', standard: 'ohne Hinweis' };
const regionName = (r) => A.set?.feeds?.regions?.[r] ?? r;

function feedResultHtml(url) {
  const r = feedRes[url];
  if (!r || r === 'busy') return '';
  if (r.status !== 'ok') return `<p class="small down">${esc(r.error || FEED_ST[r.status]?.[1] || 'Fehler')}${r.ms ? ` · ${num(r.ms / 1000, 1)} s` : ''}</p>`;
  const samples = (r.samples ?? []).map((x) => {
    const topics = Object.entries(x.topics ?? {}).map(([k, v]) => `${esc(TOPIC_NAMES[k] ?? k)} ${v > 0 ? '▲' : '▼'}`).join(', ');
    const sectors = (x.sectors ?? []).map((k) => esc(A.ov?.sectors?.[k] ?? k)).join(', ');
    const mood = x.relevant ? `<span class="${x.sentiment > 0 ? 'up' : x.sentiment < 0 ? 'down' : ''}">Stimmung ${num(x.sentiment, 2)}</span>` : '<span class="muted">ohne Börsenbezug</span>';
    const reg = x.region ? ` · <span title="Region der Meldung (Herkunft: ${esc(REGION_BY[x.regionBy] ?? x.regionBy ?? '')})">${esc(regionName(x.region))}${x.regionBy && x.regionBy !== 'wort' ? ` (${esc(REGION_BY[x.regionBy] ?? x.regionBy)})` : ''}</span>` : '';
    return `<li>${esc(x.title)}<small class="block">${mood}${topics ? ` · ${topics}` : ''}${sectors ? ` · ${sectors}` : ''}${reg}</small></li>`;
  }).join('');
  const rb = Object.entries(r.regionBy ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `${esc(REGION_BY[k] ?? k)} ${int(n)}`).join(', ');
  // Firmenmeldungen (npcrss.js): Schlagzeilen über einzelne Unternehmen, die bei einer fiktiven Firma nachgespielt würden
  const firm = (r.firmEvents ?? []).map((x) => `<li>${esc(x.title)}<small class="block">${esc(x.label)}${x.sign > 0 ? ' (gut)' : x.sign < 0 ? ' (schlecht)' : ''}${Number.isFinite(x.score) ? ` · Regeln ${num(x.score * 100, 0)} %${x.band === 'unsicher' ? ' (unsicher, Sprachmodell entscheidet mit)' : ''}` : ''} → ${x.sector ? `fiktive Firma der Branche ${esc(A.ov?.sectors?.[x.sector] ?? x.sector)}` : '<span class="muted">keine Branche erkannt, würde nicht platziert</span>'}</small></li>`).join('');
  return `<p class="small">${r.source ? `${esc(r.source)} · ` : ''}${int(r.count)} ${plural(r.count, 'Meldung', 'Meldungen')} · ${num(r.share * 100, 0)} % vom Regelwerk erkannt · ${num(r.ms / 1000, 1)} s</p>
    ${rb ? `<p class="small muted">Region aus: ${rb}</p>` : ''}
    ${samples ? `<details class="feed-samples"><summary>${int(r.samples.length)} Beispiele mit erkannter Wirkung</summary><ul class="small">${samples}</ul></details>` : ''}
    ${firm ? `<details class="feed-samples"><summary>${int(r.firmEvents.length)} Firmenmeldungen (würden bei einer fiktiven Firma nachgespielt)</summary><ul class="small">${firm}</ul></details>` : ''}`;
}

/** Zuordnung echter Firmenmeldungen: Schlagzeile → Regeln, Sprachmodell, Entscheidung, platziertes Ereignis (nur Admin) */
const RSS_BAND = { sicher: 'sicher', unsicher: 'unsicher', nein: 'kein Treffer' };
const RSS_DEC = { platziert: ['up', 'platziert'], verworfen: ['muted', 'verworfen'], wartet: ['sending', 'wartet auf Modell'] };
function npcRssLlmHtml(l, kinds) {
  if (!l) return '<span class="muted">Modell: nicht gefragt</span>';
  if (l.status !== 'ok') return `<span class="muted">Modell: ${esc(l.status ?? '')}</span>`;
  const verdict = l.firmEvent ? `${esc(kinds[l.kind] ?? l.kind)}${l.sign > 0 ? ' (gut)' : l.sign < 0 ? ' (schlecht)' : ''}` : 'kein Firmenereignis';
  return `Modell: <b>${verdict}</b>, Sicherheit ${num(l.confidence * 100, 0)} %${l.sector ? ` · ${esc(A.ov?.sectors?.[l.sector] ?? l.sector)}` : ''}${Number.isFinite(l.ms) ? ` · ${num(l.ms / 1000, 1)} s` : ''}`;
}
export async function npcRssLog() {
  const el = $('#npcRssLog');
  if (!el) return;
  el.innerHTML = '<p class="small muted">Lade …</p>';
  let d;
  try { d = await api('/api/admin/npcevents'); } catch (e) { el.innerHTML = `<p class="small down">${esc(e.message)}</p>`; return; }
  const r = d.rss ?? { log: [], stats: {} }, p = d.products ?? { pending: [], stats: {} };
  const kinds = r.kinds ?? {}, flagNames = r.flags ?? {};
  const rows = (r.log ?? []).map((e) => {
    const ru = e.rule ?? {};
    const flags = (ru.flags ?? []).map((f) => esc(flagNames[f] ?? f)).join(', ');
    const rule = `Regeln: <b>${esc(kinds[ru.kind] ?? e.label ?? e.kind)}</b>${Number.isFinite(ru.score) ? ` · ${num(ru.score * 100, 0)} % (${esc(RSS_BAND[ru.band] ?? ru.band ?? '')})` : ''}${flags ? ` · <span class="muted">${flags}</span>` : ''}`;
    const [cls, lbl] = RSS_DEC[e.decision ?? (e.placed ? 'platziert' : 'verworfen')] ?? ['', e.decision];
    const target = e.placed ? `${e.kind !== ru.kind && ru.kind ? `als ${esc(e.label ?? e.kind)} · ` : ''}${e.sector ? esc(A.ov?.sectors?.[e.sector] ?? e.sector) : ''}${e.sectorBy === 'modell' ? ' (Branche vom Modell)' : e.sectorBy === 'wort' ? ' (Branche aus Gattungswort)' : ''} → <b>${esc(e.firm ?? e.symbol)}</b>: ${esc(e.placed)}${Number.isFinite(e.scale) && e.scale < 1 ? ` (Wirkung ${num(e.scale * 100, 0)} %)` : ''}` : '';
    return `<li>${esc(e.headline)} <small class="muted">${esc(e.source ?? '')}${e.ts ? ` · ${esc(when(e.ts))}` : ''}</small>
      <small class="block">${rule}</small><small class="block">${npcRssLlmHtml(e.llm, kinds)}</small>
      <small class="block"><span class="badge-s ${cls}">${esc(lbl)}</span> ${target}${e.why ? ` <span class="muted">${esc(e.why)}</span>` : ''}</small></li>`;
  }).join('');
  // Zählung je Kalendertag und Art: erkannt (davon unsicher) / vom Modell geprüft / platziert
  const kk = Object.keys(kinds);
  const dayRows = (r.days ?? []).map((x) => `<tr><td>${esc(x.day)}</td>${kk.map((k) => { const c = x.kinds?.[k]; return `<td class="num">${c ? `${int(c.seen ?? 0)}${c.unsure ? ` (${int(c.unsure)})` : ''} / ${int(c.llm ?? 0)} / ${int(c.placed ?? 0)}` : '–'}</td>`; }).join('')}</tr>`).join('');
  const days = dayRows ? `<details class="feed-samples"><summary>Je Tag und Art</summary><p class="small muted">Je Zelle: erkannt (davon unsicher) / vom Modell geprüft / platziert.</p>
    <div class="scroll-x"><table class="small"><thead><tr><th>Tag</th>${kk.map((k) => `<th class="num">${esc(kinds[k])}</th>`).join('')}</tr></thead><tbody>${dayRows}</tbody></table></div></details>` : '';
  const st = r.stats ?? {}, ps = p.stats ?? {}, l = r.llm ?? {}, th = r.thresholds ?? {};
  const llmLine = !l.on ? 'Prüfung durch das Sprachmodell abgeschaltet: es zählen nur sichere Regeltreffer.'
    : `Sprachmodell ${l.configured ? (l.available ? 'bereit' : 'gesperrt (Ausfallschutz)') : 'nicht eingerichtet'} · ${int(l.remaining ?? 0)} von ${int(l.perHour ?? 0)} Prüfungen in dieser Stunde frei${l.verify ? ' · prüft auch sichere Treffer' : ''}${l.pending ? ` · ${int(l.pending)} laufen` : ''}.`;
  el.innerHTML = `<p class="small">${r.on ? 'Eingeschaltet.' : 'Abgeschaltet (Einstellung „Echte Meldungen über einzelne Unternehmen …“).'} Erkannt ${int(st.seen ?? 0)} (davon unsicher ${int(st.unsure ?? 0)}), platziert ${int(st.placed ?? 0)}, verworfen ${int(st.skipped ?? 0)}.
    Modell gefragt ${int(st.llmAsked ?? 0)}: ja ${int(st.llmYes ?? 0)}, nein ${int(st.llmNo ?? 0)}, ohne Antwort ${int(st.llmNone ?? 0)}.
    Produkte & Forschung: ${int(ps.announced ?? 0)} Termine angekündigt, ${int(ps.resolved ?? 0)} entschieden (${int(ps.ok ?? 0)} erfolgreich), ${int(ps.surprise ?? 0)} Überraschungen, ${int((p.pending ?? []).length)} Termine offen.</p>
    <p class="small muted">${llmLine} Regeln: sicher ab ${num((th.sure ?? 0.6) * 100, 0)} %, unsicher ab ${num((th.unsure ?? 0.3) * 100, 0)} % (dann entscheidet das Modell mit); das Modell setzt sich ab ${num((th.llmHigh ?? 0.8) * 100, 0)} % Sicherheit durch.</p>
    ${days}
    ${rows ? `<ul class="small feed-list">${rows}</ul>` : '<p class="small muted">Noch keine Firmenmeldungen aus echten Nachrichten.</p>'}`;
}

/** Auswahl der Standardregion eines eigenen Feeds (leer = keine; dann gilt ohne Schlagwort und Modell Inland) */
function feedRegionSelect(u, cur) {
  const opts = Object.entries(A.set.feeds.regions ?? {}).map(([k, l]) => `<option value="${esc(k)}" ${cur === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<label class="small feed-reg">Standardregion <select data-feedreg="${esc(u)}" title="Gilt nur, wenn weder Schlagworte noch das Sprachmodell eine Region erkennen"><option value="">keine</option>${opts}</select></label>`;
}

function feedRowHtml(f, checked, custom, regs = {}) {
  const u = f.url;
  return `<li class="feed-row"><label class="check"><input type="checkbox" data-feed="${esc(u)}" ${checked ? 'checked' : ''}><span><b>${esc(f.name)}</b>
      <small class="block muted">${esc(hostOf(u))} · Gewicht ${num(f.weight, 1)}${f.on ? ' · empfohlen' : ''}${!custom && f.region ? ` · <span title="Gilt nur, wenn weder Schlagworte noch das Sprachmodell eine Region erkennen">Standardregion ${esc(regionName(f.region))}</span>` : ''}</small></span></label>
    <span class="feed-st" data-st="${esc(u)}">${feedStatusHtml(u)}</span>
    ${custom ? `${feedRegionSelect(u, regs[u] ?? '')}<button type="button" class="btn ghost small" data-a="feedRemove" data-url="${esc(u)}">Entfernen</button>` : ''}
    <div class="feed-res" data-res="${esc(u)}">${feedResultHtml(u)}</div></li>`;
}

function feedsHtml(active, regs = A.set.values.news.feedRegions ?? {}) {
  const F = A.set.feeds;
  const on = new Set(active);
  const known = new Set(F.catalog.map((f) => f.url));
  for (const u of [...active, ...Object.keys(regs)]) if (!known.has(u) && !feedCustom.includes(u)) feedCustom.push(u);
  const cats = Object.entries(F.categories).map(([k, label]) => {
    const list = F.catalog.filter((f) => f.cat === k);
    if (!list.length) return '';
    const n = list.filter((f) => on.has(f.url)).length;
    return `<fieldset class="feed-cat"><legend>${esc(label)} <span class="muted small">${int(n)} von ${int(list.length)} aktiv</span></legend>
      <ul class="feed-list">${list.map((f) => feedRowHtml(f, on.has(f.url), false)).join('')}</ul></fieldset>`;
  }).join('');
  return `<div class="set-row wide feed-mgr" id="feedMgr" data-sec="news" data-key="feeds" data-type="feeds">
    <p class="small"><b>${int(active.length)} ${plural(active.length, 'Feed', 'Feeds')} aktiv.</b> Verwendet werden nur Überschrift, Anrisstext und Link; die Quelle steht an jeder Meldung.
      Dieselbe Geschichte aus vielen Quellen wirkt nur einmal voll, und je Thema gilt ein Wirkungsbudget: Mehr Quellen bringen mehr Überblick, nicht mehr Kursausschläge.
      Die Adressen im Katalog sind unbestätigt, bis die Prüfung sie vom Server aus erreicht hat.</p>
    <div class="admin-actions"><button type="button" class="btn ghost" data-a="feedCheck">${icon('refresh')} Aktive Feeds prüfen</button>
      <button type="button" class="btn ghost" data-a="feedCheck" data-scope="all">Ganzen Katalog prüfen</button>
      <button type="button" class="btn ghost" data-a="feedRecommended">Empfohlene Auswahl</button>
      <button type="button" class="btn ghost" data-a="npcRssLog" title="Welche echten Schlagzeilen über Unternehmen bei welcher fiktiven Firma nachgespielt wurden">Firmenmeldungen: Zuordnung</button></div>
    <div id="npcRssLog" aria-live="polite"></div>
    <p class="small muted" id="feedNote" aria-live="polite">Die Prüfung ruft jeden Feed einmal ab und zeigt, was das Regelwerk daraus machen würde – ohne Kursimpulse. Auswahl danach mit „Änderungen speichern“ übernehmen.</p>
    <div class="feed-cats">${cats}
    <fieldset class="feed-cat" data-sec="news" data-key="feedRegions" data-type="feedregions"><legend>Eigene Feeds</legend>${feedCustom.length ? `<ul class="feed-list">${feedCustom.map((u) => feedRowHtml({ url: u, name: hostOf(u), weight: F.customWeight, on: false }, on.has(u), true, regs)).join('')}</ul>
      <p class="small muted">Region einer Meldung: Schlagwort in der Überschrift, dann im Anrisstext, dann die Einschätzung des Sprachmodells, dann die Standardregion der Quelle, sonst Inland.</p>` : '<p class="small muted">Keine.</p>'}
      <div class="inline-form"><label class="sr" for="feedUrl">Adresse eines RSS- oder Atom-Feeds</label><input id="feedUrl" type="url" inputmode="url" placeholder="https://… (RSS oder Atom)" autocomplete="off"><button type="button" class="btn ghost" data-a="feedAdd">Hinzufügen</button></div>
    </fieldset></div></div>`;
}

const feedsCurrent = () => readField($('#feedMgr'));
const feedRegionsCurrent = () => { const el = $('#feedMgr [data-key="feedRegions"]'); return el ? readField(el) : {}; };
function feedsRedraw(active) {
  const el = $('#feedMgr');
  if (!el) return;
  el.outerHTML = feedsHtml(active ?? feedsCurrent(), feedRegionsCurrent());
  $('#feedMgr').dispatchEvent(new Event('input', { bubbles: true }));
}

export async function feedCheck(all) {
  const cur = feedsCurrent();
  const urls = all ? [...new Set([...A.set.feeds.catalog.map((f) => f.url), ...cur])] : cur;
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
  $('#feedNote').textContent = `Prüfe ${int(urls.length)} ${plural(urls.length, 'Feed', 'Feeds')} – je Anbieter nacheinander, höchstens 8 s je Feed …`;
  try {
    const r = await api('/api/admin/feedcheck', { method: 'POST', body: { urls, regions: feedRegionsCurrent() } });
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

export function feedAdd() {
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

export function feedRemove(u) {
  feedCustom = feedCustom.filter((x) => x !== u);
  feedsRedraw(feedsCurrent().filter((x) => x !== u));
}

export function feedRecommended() {
  const keep = feedsCurrent().filter((u) => !A.set.feeds.catalog.some((f) => f.url === u));
  feedsRedraw([...A.set.feeds.recommended, ...keep]);
  toast('Empfohlene Auswahl eingetragen (eigene Feeds bleiben) – zum Übernehmen speichern.', 'info');
}

export function settingsHtml() {
  if (!A.set) return '<p class="muted">Lade …</p>';
  // Gruppen über alle Bereiche (Spiel, Nachrichten, E-Mail) einsammeln
  const groups = new Map();
  for (const [section, entries] of Object.entries(A.set.schema)) {
    for (const [k, meta] of Object.entries(entries)) {
      if (section === 'news' && (k === 'feeds' || k === 'feedRegions') && A.set.feeds) continue;   // eigene Karte (Feed-Verwaltung)
      if (!groups.has(meta.group)) groups.set(meta.group, []);
      groups.get(meta.group).push([section, k, meta]);
    }
  }
  const known = new Set(SET_CATS.flatMap((c) => c[3]));
  const cats = [...SET_CATS];
  const rest = [...groups.keys()].filter((g) => !known.has(g));
  if (rest.length) cats.push(['other', 'Sonstiges', 'gear', rest]);
  if (!cats.some((c) => c[0] === A.setCat)) A.setCat = cats[0][0];
  const nav = cats.map(([id, label, ic, gs]) => {
    const n = gs.reduce((a, g) => a + (groups.get(g)?.length ?? 0), 0);
    return `<button type="button" class="set-cat" data-setcat="${id}" ${id === A.setCat ? 'aria-current="true"' : ''}>${icon(ic)}<span class="set-cat-l">${esc(label)}</span><span class="set-cat-n" data-catn="${id}" title="Geänderte, noch nicht gespeicherte Felder"></span><small>${int(n)}</small></button>`;
  }).join('');
  const panes = cats.map(([id, label, , gs]) => `<div class="set-pane" data-pane="${id}" ${id === A.setCat ? '' : 'hidden'}>
      <h2 class="set-pane-h">${esc(label)}</h2>
      ${gs.filter((g) => groups.has(g)).map((g) => `<div class="card set-card"><h3 class="card-h">${esc(g)}</h3><div class="body">
        ${groups.get(g).map(([section, k, meta]) => fieldHtml(section, k, meta, A.set.values[section][k])).join('')}
        ${groupExtraHtml(g)}
      </div></div>`).join('')}
      ${id === 'news' && A.set.feeds ? `<div class="card set-card"><h3 class="card-h">Nachrichtenquellen (RSS-Feeds)</h3><div class="body">${feedsHtml(A.set.values.news.feeds ?? [])}</div></div>` : ''}
    </div>`).join('');
  return `<div class="card set-bar"><div class="body admin-actions">
      <button type="button" class="btn" data-a="saveSettings">Änderungen speichern</button>
      <button type="button" class="btn ghost" data-a="resetSettings">Verwerfen</button>
      <span class="muted small" id="setChanged">Keine Änderungen.</span>
      <label class="sr" for="setSearch">Einstellung suchen</label><input id="setSearch" type="search" placeholder="Einstellung suchen …" value="${esc(A.setQuery)}" autocomplete="off"></div>
      <p class="err-line pad" id="setErr" role="alert"></p></div>
    <div class="set-layout"><nav class="set-nav" aria-label="Kategorien der Einstellungen">${nav}</nav>
      <div class="set-main"><p class="muted" id="setNoHit" hidden>Keine Einstellung gefunden.</p>${panes}</div></div>`;
}

// Kategorie wechseln bzw. Suchfilter anwenden (ohne Neuzeichnen, damit Eingaben erhalten bleiben)
export function applySetView() {
  const q = A.setQuery.trim().toLowerCase();
  for (const b of $$('#sec-settings [data-setcat]')) {
    if (!q && b.dataset.setcat === A.setCat) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
  let hits = 0;
  for (const pane of $$('#sec-settings [data-pane]')) {
    if (!q) {
      pane.hidden = pane.dataset.pane !== A.setCat;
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

export function updateCatCounts() {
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
  if (t === 'feedregions') {
    // nach Adresse sortiert wie auf dem Server (feeds.js cleanFeedRegions), damit der Vergleich mit dem Gespeicherten passt
    const e = [...el.querySelectorAll('[data-feedreg]')].filter((x) => x.value).map((x) => [x.dataset.feedreg, x.value]);
    return Object.fromEntries(e.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
  }
  if (t === 'number') return el.value === '' ? NaN : Number(el.value);
  return el.value;
}

export function diffSettings() {
  const patch = {};
  const changed = [];
  for (const el of $$('#sec-settings [data-key]')) {
    const s = el.dataset.sec, k = el.dataset.key;
    const v = readField(el);
    const cur = A.set.values[s][k];
    const same = JSON.stringify(v) === JSON.stringify(cur);
    el.closest('.set-row').classList.toggle('changed', !same);
    if (!same) { (patch[s] ??= {})[k] = v; changed.push(A.set.schema[s][k].label); }
  }
  return { patch, changed };
}

/** Spielkalender: fest Echtzeit (kein Zeitmodus mehr zur Auswahl); nur zur Information */
function calendarHtml() {
  const c = A.set?.calendar;
  if (!c) return '';
  return `<div class="presets set-cal" id="presetHint"><b>Spielkalender: ${esc(c.mode === 'realtime' ? 'Echtzeit' : c.label ?? c.mode)}</b> – ${int(c.daysPerYear)} Handelstage je Spieljahr, Quartal ${int(c.quarterDays)} Handelstage, Saison ${int(c.seasonDays)} Tage. Fest eingestellt; einen Zeitmodus gibt es nicht mehr zur Auswahl.${c.dev ? ' <span class="gold-t">Entwickler-Uhr aktiv (Test- oder Messbetrieb).</span>' : ''}</div>`;
}
/** frühere Vorschau beim Wechsel des Zeitmodus – bleibt als leere Funktion für die Aufrufer */
export function updatePresetHint() {}

export async function saveSettings() {
  const { patch, changed } = diffSettings();
  $('#setErr').textContent = '';
  if (!changed.length) { toast('Keine Änderungen.', 'info'); return; }
  for (const el of $$('#sec-settings input[type=number]')) {
    if (!el.checkValidity()) { $('#setErr').textContent = `${A.set.schema[el.dataset.sec][el.dataset.key].label}: Wert außerhalb des erlaubten Bereichs.`; el.focus(); return; }
  }
  try {
    const r = await api('/api/admin/settings', { method: 'PUT', body: patch });
    A.set = r;
    toast(r.changed.length ? `Gespeichert: ${r.changed.join(', ')}` : 'Gespeichert (keine Änderung).', 'ok');
    render();
  } catch (e) {
    $('#setErr').textContent = e.message;
    toast(e.message, 'err', { title: 'Nicht gespeichert' });
  }
}
