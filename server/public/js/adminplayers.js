// Admin-Bereiche „Spieler“ und „Bot-Erkennung“: Einladungscodes, Spielerliste mit Aktionen, Bot-Verdacht und
// Zugangsschlüssel der KI-Agenten.
import { api } from './net.js';
import { toast, ask, openModal } from './ui.js';
import { esc, $, int, eur, when, dateY, ago, plural } from './util.js';
import { icon } from './icons.js';
import { multiHtml } from './syswatch.js';
import { A, action } from './adminbase.js';
import { goSet } from './adminsettings.js';
import { UNL_FEATURES, UNL_BY_ID } from './unlocks.js';
import { areaHead, capList, dangerZone, fold, refreshHead } from './adminhead.js';

// ================================================================ Einladungen
export function inviteStatsHtml(st) {
  if (!st) return '';
  const mode = st.inviteOnly ? '<span class="badge-s halt">nur mit Einladung</span>' : st.enabled ? '<span class="badge-s div">aktiv</span>' : '<span class="badge-s">aus</span>';
  return `<div class="card"><h2 class="card-h">Einladungen ${mode}</h2><div class="body"><div class="kpis">
      <div><small>Mails verschickt</small><b>${int(st.mails)}</b>${st.mailRequests > st.mails ? `<small>${int(st.mailRequests)} Anfragen</small>` : ''}</div>
      <div><small>Registrierungen</small><b>${int(st.registered)}</b><small>${int(st.viaPlayers)} Spieler · ${int(st.viaCodes)} Codes</small></div>
      <div><small>Aktiv (erster Handel)</small><b>${int(st.active)}</b><small>${int(st.rewarded)} belohnt</small></div>
      <div><small>Abmeldungen</small><b>${int(st.optouts)}</b></div>
    </div>${st.mailLinkMissing ? '<p class="small warn"><b>Einladungsmails sind gesperrt:</b> In den Einstellungen (E-Mail) fehlt die „Adresse des Spiels (für Links)“. Ohne sie werden keine Einladungsmails verschickt, damit Links nie aus der Anfrage übernommen werden.</p>' : ''}<p class="small muted">Tageslimit ${int(st.dailyLimit)} Mails je Spieler. Codes verwalten unter <button type="button" class="linkish" data-a="goPlayers">Spieler</button>.</p></div></div>`;
}

export async function loadInvites() {
  try { A.inv = await api('/api/admin/invites'); } catch (e) { toast(e.message, 'err'); return; }
  const el = $('#invAdmin');
  if (el) el.outerHTML = invitesAdminHtml();
  if (A.sec === 'players') refreshHead();
}

const INV_STATE = { aktiv: 'div', aufgebraucht: '', widerrufen: 'short' };
export function invitesAdminHtml() {
  if (!A.inv) return '<div class="card" id="invAdmin"><h2 class="card-h">Einladungscodes</h2><div class="body"><p class="muted">Lade …</p></div></div>';
  const st = A.inv.stats;
  // aktive Codes zuerst, dann die neuesten
  const invCap = capList('inv', [...A.inv.codes].sort((a, b) => (a.state === 'aktiv' ? 0 : 1) - (b.state === 'aktiv' ? 0 : 1) || b.created - a.created), 5);
  return `<div class="card" id="invAdmin"><h2 class="card-h">Einladungscodes <span class="muted small">${st.inviteOnly ? 'Registrierung nur mit Einladung' : 'Registrierung offen'}</span></h2><div class="body">
    ${fold('invHelp', 'Wofür Einladungscodes?', '<p class="small muted">Codes für die ersten Spieler (oder eine Gruppe): einmalig oder für mehrere Registrierungen nutzbar. Spieler haben zusätzlich ihren eigenen Link. Das Konto über den Einrichtungscode ist immer möglich.</p>')}
    <form class="inv-form" id="invCodeForm"><div class="adm-f inv-uses"><label for="invUses">Registrierungen je Code</label><input id="invUses" type="number" min="1" max="1000" value="1"></div>
      <div class="adm-f"><label for="invNote">Notiz (optional)</label><input id="invNote" maxlength="80" placeholder="z. B. „Stammtisch“"></div><button type="submit" class="btn">Code erzeugen</button></form>
    ${A.inv.codes.length ? `<table class="inv-codes ad-cards"><thead><tr><th>Code</th><th>Notiz</th><th class="num">Genutzt</th><th>Status</th><th>Erstellt</th><th>Registriert</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>
      ${invCap.shown.map((c) => `<tr><td><b class="code">${esc(c.code)}</b></td><td data-l="Notiz">${esc(c.note || '–')}</td><td class="num" data-l="Genutzt">${int(c.uses)} / ${int(c.max)}</td>
        <td data-l="Status"><span class="badge-s ${INV_STATE[c.state] ?? ''}">${esc(c.state)}</span></td><td class="small" data-l="Erstellt">${dateY(c.created)} · ${esc(c.by)}</td>
        <td class="small" data-l="Registriert">${esc(c.players.join(', ') || '–')}</td>
        <td>${c.state === 'aktiv' ? `<button type="button" class="btn sell small" data-a="invRevoke" data-code="${esc(c.code)}">Widerrufen</button>` : ''}</td></tr>`).join('')}
    </tbody></table>${invCap.btn}` : '<p class="muted">Noch keine Codes.</p>'}
  </div></div>`;
}

// ================================================================ Spieler
const PL_VIEWS = [['all', 'Alle'], ['humans', 'Menschen'], ['online', 'Online'], ['rivals', 'Rivalen'], ['banned', 'Gesperrt'], ['muted', 'Stumm'], ['admins', 'Admins']];
const PL_TEST = { all: () => true, humans: (p) => !p.rival, online: (p) => p.online, rivals: (p) => !!p.rival, banned: (p) => p.banned, muted: (p) => p.mutedUntil > Date.now(), admins: (p) => p.isAdmin };
export function playersHtml() {
  const f = A.filter.toLowerCase();
  const view = PL_TEST[A.pView] ? A.pView : 'all';
  const all = A.ov.players;
  const list = all.filter((p) => PL_TEST[view](p) && (!f || p.name.toLowerCase().includes(f) || (p.email ?? '').toLowerCase().includes(f))).sort((a, b) => b.equity - a.equity);
  const cap = capList('players', list, 20);
  const chips = PL_VIEWS.map(([k, l]) => { const n = all.filter(PL_TEST[k]).length; return k !== 'all' && !n ? '' : `<button type="button" class="ad-chip" data-a="plView" data-v="${k}" aria-pressed="${k === view}">${esc(l)} <small>${int(n)}</small></button>`; }).join('');
  // Je Spieler eine Zeile (am Handy eine Karte). Aktionen hinter „Verwalten“: oben die harmlosen, darunter abgesetzt
  // und eingeklappt die Gefahrenzone (Depot zurücksetzen, Sperren, Löschen) – die Bestätigungen bleiben unverändert.
  return `<div class="card" id="plList"><h2 class="card-h">Spieler <span class="muted small">${int(list.length)} von ${int(all.length)}</span></h2>
    <div class="body ad-pl-tools"><div class="admin-actions"><label class="sr" for="pFilter">Spieler filtern</label><input id="pFilter" type="search" placeholder="Name oder E-Mail filtern" value="${esc(A.filter)}" autocomplete="off"></div>
      <div class="ad-chips" role="group" aria-label="Spieler zeigen">${chips}</div></div>
    <div class="body flush">${list.length ? `<table class="pl-table"><thead><tr><th>Spieler</th><th class="num">Depot</th><th class="num">Trades</th><th class="num">Stufe</th><th class="num">Elo</th><th>Aufsicht</th><th>Status</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>
    ${cap.shown.map((p) => {
      const muted = p.mutedUntil > Date.now();
      const st = [p.online ? '<span class="online">● online</span>' : `<span class="muted">${p.lastSeen ? ago(p.lastSeen) : '–'}</span>`, p.isAdmin ? '<span class="badge-s earn">Admin</span>' : '', p.banned ? '<span class="badge-s short">gesperrt</span>' : '', p.locked ? '<span class="badge-s halt">Depot gesperrt</span>' : '', p.firmEarly ? '<span class="badge-s earn">Firma freigegeben</span>' : '', p.unl?.early?.length ? `<span class="badge-s earn" title="Vorzeitig freigegeben: ${esc(p.unl.early.map((x) => UNL_BY_ID[x]?.short ?? UNL_BY_ID[x]?.title ?? x).join(', '))}">${int(p.unl.early.length)} vorzeitig frei</span>` : '', muted ? `<span class="badge-s halt">stumm bis ${when(p.mutedUntil)}</span>` : ''].filter(Boolean).join(' ');
      const c = p.compliance ?? {};
      const d = `data-id="${esc(p.id)}" data-name="${esc(p.name)}"`;
      const acts = `<div class="row-actions">
          <button type="button" class="btn ghost small" data-p="cash" ${d}>Geld / Nachschuss</button>
          ${p.rival ? '' : `<button type="button" class="btn ghost small" data-p="${muted ? 'unmute' : 'mute'}" ${d}>${muted ? 'Stumm aufheben' : 'Stummschalten'}</button>`}
          ${p.rival ? '' : `<button type="button" class="btn ghost small" data-p="career" ${d}>Karriere</button>`}
          ${c.cases ? `<button type="button" class="btn ghost small" data-p="clearCompliance" ${d}>Aufsicht zurücksetzen</button>` : ''}
          ${p.rival ? '' : `<button type="button" class="btn ghost small" data-p="firmEarly" data-v="${p.firmEarly ? '0' : '1'}" ${d} title="Firmengründung unabhängig von der Mindeststufe">${p.firmEarly ? 'Firmen-Freigabe zurücknehmen' : 'Firma vorzeitig freigeben'}</button>`}
          ${p.unl && (p.unl.locked.length || p.unl.early.length) ? `<button type="button" class="btn ghost small" data-p="unl" ${d} title="Gesperrte Funktionen (Stufen) vorzeitig freischalten, z. B. Krypto">Funktionen freigeben</button>` : ''}
          ${p.rival ? '' : `<button type="button" class="btn ghost small" data-p="admin" data-v="${p.isAdmin ? '0' : '1'}" ${d}>${p.isAdmin ? 'Admin entziehen' : 'Zum Admin machen'}</button>`}
          ${p.banned ? `<button type="button" class="btn ghost small" data-p="unban" ${d}>Entsperren</button>` : ''}
        </div>
        ${dangerZone(`pld:${p.id}`, `<div class="row-actions pl-danger">
          <button type="button" class="btn ghost small" data-p="reset" ${d}>Depot zurücksetzen</button>
          ${p.banned ? '' : `<button type="button" class="btn sell small" data-p="ban" ${d}>Sperren</button>`}
          <button type="button" class="btn sell small" data-p="delete" ${d}>Löschen</button></div>`, { hint: 'Depot zurücksetzen, Sperren, Löschen' })}`;
      return `<tr class="${p.banned ? 'is-banned' : ''}"><td class="pl-name"><b>${esc(p.name)}</b>${p.rival ? ` <span class="ki-badge" title="Computergesteuerter Rivale">KI</span>${p.rival.active ? '' : ' <span class="muted small">pausiert</span>'}` : ''}<small class="block muted">${p.rival ? 'computergesteuert' : esc(p.email || 'keine E-Mail')} · seit ${dateY(p.joined)}</small></td>
        <td class="num" data-l="Depot">${eur(p.equity, 0)}${p.shortValue ? `<small class="block muted">Short ${eur(p.shortValue, 0)}</small>` : ''}</td><td class="num" data-l="Trades">${int(p.trades)}</td><td class="num" data-l="Stufe">${int(p.level)}${p.career ? `<small class="block muted" title="Karrierepunkte (${esc(p.career.title)})">${int(p.career.points)} KP</small>` : ''}</td><td class="num" data-l="Elo">${int(p.elo)}</td>
        <td class="small" data-l="Aufsicht">${c.cases || c.fines ? `${int(c.cases)} Fälle · ${int(c.fines)} Bußgelder${c.finedTotal ? ` (${eur(c.finedTotal, 0)})` : ''}` : '<span class="muted">keine Fälle</span>'}</td><td data-l="Status">${st}</td>
        <td class="pl-acts">${fold(`pl:${p.id}`, 'Verwalten', acts, { cls: 'ad-rowacts' })}</td></tr>`;
    }).join('')}</tbody></table>${cap.btn}` : '<p class="muted pad">Kein Spieler passt zum Filter.</p>'}</div></div>`;
}

export async function playerAction(b) {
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
  else if (a === 'career') openCareerAdmin(id, name);
  else if (a === 'clearCompliance') { if (await ask({ title: 'Aufsichtsakte zurücksetzen?', text: `Verfahren, Verwarnungen und Bußgeldzähler von ${name} werden auf null gesetzt.` })) await action('clearCompliance', { id }, 'Aufsichtsakte zurückgesetzt.'); }
  else if (a === 'unl') openUnlAdmin(id, name);
  else if (a === 'firmEarly') {
    const on = b.dataset.v === '1';
    if (await ask({ title: on ? `${name}: Firmengründung freigeben?` : `${name}: Freigabe zurücknehmen?`, text: on ? 'Der Spieler darf eine eigene Firma gründen, auch wenn er die Mindeststufe noch nicht erreicht hat. Alle übrigen Bedingungen (Mindestkapital, Höchstzahl je Saison, eine Firma je Spieler) gelten weiter.' : 'Der Spieler kann erst wieder ab der eingestellten Mindeststufe gründen. Eine schon gegründete Firma bleibt bestehen.', ok: on ? 'Freigeben' : 'Zurücknehmen' })) await action('firmEarly', { id, value: on }, on ? `${name} darf jetzt eine Firma gründen.` : `Freigabe für ${name} zurückgenommen.`);
  }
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

// ---------------------------------------------------------------- Stufen: Funktionen vorzeitig freigeben (unlocks.js)
function openUnlAdmin(id, name) {
  const p = A.ov.players.find((x) => x.id === id);
  const u = p?.unl;
  if (!u) { toast('Für diesen Spieler gelten keine Stufen – alles ist frei.'); return; }
  const rows = UNL_FEATURES.filter((f) => u.locked.includes(f.id) || u.early.includes(f.id)).map((f) => {
    const early = u.early.includes(f.id);
    return `<label class="ua-row"><input type="checkbox" value="${esc(f.id)}" ${early ? 'checked' : ''} data-was="${early ? '1' : '0'}"><span class="ua-t">${esc(f.short ?? f.title)}${early ? '<small>vorzeitig freigegeben</small>' : ''}</span><span class="ua-lv">Stufe ${int(f.level)}</span></label>`;
  }).join('');
  const { el, close } = openModal(`<h2>${esc(name)}: Funktionen freigeben</h2>
    <p class="muted small">Angehakte Funktionen sind sofort frei – unabhängig von Stufe, Trades und Spieltagen. Der Spieler bekommt einen Hinweis. Krypto steckt in „Rohstoffe, Devisen und WiboCoin“.</p>
    <div class="ua-list">${rows}</div>
    <div class="dlg-actions"><button type="button" class="btn ghost" data-r="no">Abbrechen</button><button type="button" class="btn" data-r="ok">Übernehmen</button></div>`);
  el.querySelector('[data-r="no"]').addEventListener('click', () => close());
  el.querySelector('[data-r="ok"]').addEventListener('click', async () => {
    const boxes = [...el.querySelectorAll('input[type=checkbox]')];
    const grant = boxes.filter((b) => b.checked && b.dataset.was === '0').map((b) => b.value);
    const revoke = boxes.filter((b) => !b.checked && b.dataset.was === '1').map((b) => b.value);
    close();
    if (grant.length) await action('unlGrant', { id, value: grant }, `${name}: ${grant.map((x) => UNL_BY_ID[x].short ?? UNL_BY_ID[x].title).join(', ')} freigegeben.`);
    if (revoke.length) await action('unlRevoke', { id, value: revoke }, `${name}: Freigabe zurückgenommen.`);
  });
}

// ---------------------------------------------------------------- Karriere eines Spielers (career.js)
function careerAdminBody(v) {
  const seasons = v.archive ?? [];
  const parts = (n) => (v.details?.[n]?.parts ?? []).filter((x) => x.pts).map((x) => `${esc(x.label)} ${int(x.pts)}`).join(' · ');
  return `<div class="kpis"><div><small>Karrierepunkte</small><b>${int(v.points)}</b></div><div><small>Karriererang</small><b>${esc(v.rank.title)}</b></div>
      <div><small>Ø-Perzentil</small><b>${v.avgPct ?? '–'}</b></div><div><small>Saisons</small><b>${int(v.seasons)}</b></div></div>
    <p class="muted small">Deckel je Saison ${int(v.weights.cap)} · Gewichte: Wertung ${int(v.weights.rank)} %, Liga ${int(v.weights.league)} %, Index ${int(v.weights.alpha)} %, Ziele ${int(v.weights.goals)} %, Battles ${int(v.weights.battle)} %, Firma ${int(v.weights.firm)} % (${goSet('players', 'Einstellungen → Karriere')})</p>
    <div class="scroll-x"><table><thead><tr><th>Saison</th><th class="num">Punkte</th><th class="num">Platz</th><th class="num">Rendite</th><th>Bausteine</th></tr></thead><tbody>
      ${seasons.map((e) => `<tr><td>${int(e.n)}${e.est ? ' <small class="muted">geschätzt</small>' : ''}</td><td class="num">${int(e.pts)}</td><td class="num">${e.rank ? `${int(e.rank)} / ${int(e.of)}` : '–'}</td><td class="num">${Number.isFinite(e.returnPct) ? `${e.returnPct >= 0 ? '+' : '−'}${Math.abs(e.returnPct).toFixed(2).replace('.', ',')} %` : '–'}</td><td class="small">${parts(e.n) || '–'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Noch keine Saison gewertet.</td></tr>'}
      ${v.legacy ? `<tr><td colspan="5" class="muted small">Dazu ${int(v.legacy.seasons)} ${plural(v.legacy.seasons, 'frühere Saison', 'frühere Saisons')} aus Altdaten: ${int(v.legacy.pts)} Punkte</td></tr>` : ''}</tbody></table></div>
    <h3 class="h4">Korrekturen</h3>
    ${v.adj?.length ? `<ul class="small">${v.adj.map((a) => `<li><b>${a.delta > 0 ? '+' : ''}${int(a.delta)}</b> ${esc(a.why)} <span class="muted">· ${esc(a.by ?? '')} · ${dateY(a.ts)} · Saison ${int(a.season)}</span></li>`).join('')}</ul>` : '<p class="muted small">Keine Korrekturen.</p>'}
    <form id="carAdjForm" class="admin-actions" autocomplete="off">
      <label for="carAdjDelta">Punkte (+/−)</label><input id="carAdjDelta" type="number" step="1" min="-1000" max="1000" required style="width:7em">
      <label for="carAdjWhy">Grund</label><input id="carAdjWhy" maxlength="200" minlength="3" required placeholder="z. B. Turniersieg nicht gezählt">
      <button type="submit" class="btn">Korrektur buchen</button></form>
    <p class="muted small">Jede Korrektur steht im Audit-Protokoll und der Spieler wird mit dem Grund benachrichtigt. Die Summe fällt nie unter null.</p>`;
}

async function openCareerAdmin(id, name) {
  let v;
  try { v = await api(`/api/admin/career/${encodeURIComponent(id)}`); } catch (e) { toast(e.message, 'err'); return; }
  const { el } = openModal(`<h2>Karriere: ${esc(name)}</h2><div id="carAdmBody">${careerAdminBody(v)}</div>`, { wide: true, cls: 'car-adm' });
  el.addEventListener('submit', async (e) => {
    if (e.target.id !== 'carAdjForm') return;
    e.preventDefault();
    // Werte lesen, bevor der Bestätigungsdialog geöffnet wird
    const delta = Math.trunc(Number(el.querySelector('#carAdjDelta').value));
    const why = el.querySelector('#carAdjWhy').value.trim();
    if (!Number.isFinite(delta) || !delta) { toast('Bitte eine ganze Zahl ungleich 0 eingeben.', 'err'); return; }
    if (why.length < 3) { toast('Bitte einen Grund angeben (mindestens 3 Zeichen).', 'err'); return; }
    if (!(await ask({ title: `${delta > 0 ? '+' : ''}${delta} Karrierepunkte für ${name}?`, text: `Grund: ${why}`, ok: 'Buchen' }))) return;
    const r = await action('careerAdjust', { id, value: { delta, why } }, `Karriere von ${name}: ${delta > 0 ? '+' : ''}${delta} Punkte gebucht.`);
    if (!r) return;
    try { v = await api(`/api/admin/career/${encodeURIComponent(id)}`); const b = el.querySelector('#carAdmBody'); if (b) b.innerHTML = careerAdminBody(v); } catch (err) { toast(err.message, 'err'); }
  });
}

// ---------------------------------------------------------------- Bot-Erkennung
let bots = null;
let agentKeys = null;   // KI-Agenten (MCP): aktive Schlüssel
const BOT_LEVEL = { verdacht: '<span class="badge-s short">Verdacht</span>', auffaellig: '<span class="badge-s halt">auffällig</span>', ok: '<span class="badge-s">unauffällig</span>' };
export async function loadBots() {
  try { bots = await api('/api/admin/bots'); } catch (e) { toast(e.message, 'err'); bots = { list: [], log: [] }; }
  try { agentKeys = await api('/api/admin/keys'); } catch { agentKeys = null; }
  const n = bots.list.filter((b) => b.level === 'verdacht' && !b.ok && !b.banned).length;
  const c = $('#botCount'); if (c) { c.hidden = !n; c.textContent = String(n); }
  if (A.sec === 'bots') $('#sec-bots').innerHTML = botsHtml();
  else if (A.sec === 'overview' || A.sec === 'players') refreshHead();
}
/** Kennzahlen für die Statusköpfe (adminhead.js); null, solange nichts geladen ist */
export function botStats() {
  if (!bots) return null;
  const open = bots.list.filter((b) => !b.ok && !b.banned);
  return { suspect: open.filter((b) => b.level === 'verdacht').length, notable: open.filter((b) => b.level === 'auffaellig').length, total: bots.list.length,
    enabled: !!bots.enabled, keys: agentKeys ? agentKeys.list.length : null, keysOn: agentKeys ? !!agentKeys.enabled : null };
}
export function botsHtml() {
  if (!bots) return '<p class="muted">Lade …</p>';
  const ACT = { melden: 'nur melden', pruefen: 'Menschen-Bestätigung verlangen', bremsen: 'bremsen', pausieren: 'Handel pausieren' };
  const head = bots.enabled
    ? `<p class="small">Aktiv · Verdacht ab <b>${int(bots.threshold)}</b> Punkten · Maßnahme: <b>${esc(ACT[bots.action] ?? bots.action)}</b> (änderbar unter ${goSet('safety', 'Einstellungen → Bot-Erkennung')}). Punkte klingen mit einer Halbwertszeit von 24 Stunden ab. Computergesteuerte Rivalen sind ausgenommen.</p>`
    : `<p class="small"><b>Die Bot-Erkennung ist ausgeschaltet</b> (${goSet('safety', 'Einstellungen → Bot-Erkennung')}).</p>`;
  const rowHtml = (b) => `<tr><td class="ad-wide"><b>${esc(b.name)}</b>${b.banned ? ' <span class="badge-s short">gesperrt</span>' : ''}${b.online ? ' <span class="online">●</span>' : ''}</td>
    <td class="num" data-l="Punkte">${int(b.score)}</td><td data-l="Stufe">${b.ok ? '<span class="badge-s earn">unbedenklich</span>' : BOT_LEVEL[b.level] ?? ''}</td>
    <td class="small ad-wide" data-l="Auffälligkeiten">${(b.signals ?? []).map((s) => `${esc(s.label)} <span class="muted">(${int(s.pts)} P.${s.detail ? `, ${esc(s.detail)}` : ''})</span>`).join('<br>') || '–'}</td>
    <td class="ad-wide"><div class="row-actions">
      ${b.ok ? `<button type="button" class="btn ghost small" data-a="botWatch" data-id="${esc(b.id)}">Wieder prüfen</button>` : `<button type="button" class="btn ghost small" data-a="botOk" data-id="${esc(b.id)}" data-name="${esc(b.name)}">Unbedenklich</button>`}
      <button type="button" class="btn ghost small" data-a="botReset" data-id="${esc(b.id)}">Punkte zurücksetzen</button>
      ${b.banned ? '' : `<button type="button" class="btn sell small" data-p="ban" data-id="${esc(b.id)}" data-name="${esc(b.name)}">Sperren</button>`}
    </div></td></tr>`;
  // Verdacht zuerst, dann nach Punkten; lange Listen gekürzt
  const sorted = [...bots.list].sort((a, b) => (a.ok - b.ok) || ((a.level === 'verdacht' ? 0 : a.level === 'auffaellig' ? 1 : 2) - (b.level === 'verdacht' ? 0 : b.level === 'auffaellig' ? 1 : 2)) || b.score - a.score);
  const cap = capList('bots', sorted, 10);
  return `${areaHead('bots')}<div class="card" id="botList"><h2 class="card-h">Bot-Erkennung <button type="button" class="btn ghost small" data-a="botReload">Aktualisieren</button></h2><div class="body">${head}
    ${bots.list.length ? `<table class="ad-cards bot-table"><thead><tr><th>Spieler</th><th class="num">Punkte</th><th>Stufe</th><th>Auffälligkeiten</th><th>Aktionen</th></tr></thead><tbody>${cap.shown.map(rowHtml).join('')}</tbody></table>${cap.btn}` : '<p class="muted">Keine auffälligen Konten.</p>'}
    ${(bots.log ?? []).length ? fold('botLog', `Letzte Meldungen <small class="muted">(${int(bots.log.length)})</small>`, bots.log.map((e) => `<p class="small">${when(e.ts)} – <b>${esc(e.name)}</b> (${int(e.score)} P.): ${esc(e.signals.join(' · '))}</p>`).join('')) : '<p class="muted small">Keine Meldungen der Bot-Erkennung.</p>'}
    <details class="adm-help"><summary>Woran Bots erkannt werden</summary><ul class="small">${Object.values(bots.signals ?? {}).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <p class="muted small">Einzelne Signale reichen nicht für einen Verdacht – erst mehrere zusammen. Wer die Menschen-Bestätigung besteht, verliert den Großteil der Punkte.</p></details>
    </div></div>
    ${multiHtml()}${agentKeysHtml()}`;
}
/** KI-Agenten (MCP): aktive Zugangsschlüssel aller Spieler, Widerrufen */
function agentKeysHtml() {
  const k = agentKeys;
  if (!k) return '';
  const state = !k.enabled ? '<span class="badge-s">aus</span>' : k.trade ? '<span class="badge-s div">Lesen + Handeln</span>' : '<span class="badge-s halt">nur Lesen</span>';
  const cap = capList('keys', k.list, 8);
  const rows = cap.shown.map((x) => `<tr><td class="ad-wide"><b>${esc(x.player)}</b>${x.banned ? ' <span class="badge-s short">gesperrt</span>' : ''}${x.agent ? ` <span class="agent-badge" title="Kennzeichen „Agent“ in der Rangliste">${icon('chip')}<span>Agent</span></span>` : ''}</td>
    <td class="ad-wide" data-l="Schlüssel">${esc(x.name)}<small class="block muted"><code>${esc(x.prefix)}…</code> · erstellt ${dateY(x.created)}</small></td>
    <td data-l="Umfang"><span class="badge-s ${x.scope === 'trade' ? 'halt' : ''}">${esc(x.scopeLabel)}</span></td>
    <td class="small" data-l="Zuletzt benutzt">${x.lastUsed ? ago(x.lastUsed) : 'nie'}</td><td class="num" data-l="Aufrufe">${int(x.calls)}</td><td class="num" data-l="Orders">${int(x.orders)}</td><td class="num" data-l="Sitzungen">${int(x.sessions)}</td>
    <td class="ad-wide"><button type="button" class="btn sell small" data-a="keyRevoke" data-id="${esc(x.id)}" data-name="${esc(x.name)}" data-player="${esc(x.player)}">Widerrufen</button></td></tr>`).join('');
  return `<div class="card" id="agentKeysAdmin"><h2 class="card-h"><span class="ch-t">${icon('chip')} KI-Agenten (MCP)</span> ${state}</h2><div class="body">
    ${fold('keysHelp', 'Wie Agenten-Schlüssel funktionieren', `<p class="small">Spieler können im Profil Zugangsschlüssel für KI-Agenten erzeugen (Endpunkt <code>/mcp</code>). Je Schlüssel höchstens <b>${int(k.rateLimit)}</b> Aufrufe und <b>${int(k.orderLimit)}</b> Orders pro Minute;
      erlaubte Browser-Origins: ${k.origins.length ? k.origins.map((o) => `<code>${esc(o)}</code>`).join(', ') : 'keine (nur Programme und Kommandozeile)'} (${goSet('safety', 'Einstellungen → KI-Agenten')}).
      MCP-Aufrufe bekommen keine Bot-Punkte und keine Menschen-Bestätigung – sie sind erklärte Automatisierung und in der Rangliste als „Agent“ gekennzeichnet. Jede Order über MCP steht im Protokoll.</p>`)}
    ${k.list.length ? `<table class="ad-cards"><thead><tr><th>Spieler</th><th>Schlüssel</th><th>Umfang</th><th>Zuletzt benutzt</th><th class="num">Aufrufe</th><th class="num">Orders</th><th class="num">Sitzungen</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>${rows}</tbody></table>${cap.btn}` : '<p class="muted">Keine aktiven Schlüssel.</p>'}
  </div></div>`;
}
export async function keyRevoke(a) {
  if (!(await ask({ title: `Schlüssel „${a.dataset.name}“ von ${a.dataset.player} widerrufen?`, text: 'Der Agent verliert sofort den Zugang. Der Spieler wird benachrichtigt.', ok: 'Widerrufen', danger: true }))) return;
  try { await api(`/api/admin/keys/${encodeURIComponent(a.dataset.id)}/revoke`, { method: 'POST', body: {} }); toast('Schlüssel widerrufen.', 'ok'); loadBots(); } catch (e) { toast(e.message, 'err'); }
}
export async function botAction(a) {
  const id = a.dataset.id;
  if (a.dataset.a === 'botOk' && !await ask({ title: `${a.dataset.name} als unbedenklich markieren?`, text: 'Das Konto wird von der Bot-Erkennung ausgenommen (z. B. für erlaubte Test-Skripte).', ok: 'Markieren' })) return;
  try { await api(`/api/admin/bots/${encodeURIComponent(id)}`, { method: 'POST', body: { action: a.dataset.a } }); toast('Gespeichert.', 'ok'); loadBots(); } catch (e) { toast(e.message, 'err'); }
}
