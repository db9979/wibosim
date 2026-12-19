// Admin-Menü (Team Wache): Karte „Ausfall-Meldungen“ (Protokoll und Einstellungen → Datenpflege) und Liste
// „Mehrfachkonten“ (Bot-Erkennung & Agenten). Server: src/sysalerts.js, src/multiacct.js, Verdrahtung src/syswatch.js.
import { api } from './net.js';
import { toast, ask, openModal } from './ui.js';
import { esc, $$, int, when, ago } from './util.js';
import { icon } from './icons.js';
import { capList, fold } from './adminhead.js';

// ---------------------------------------------------------------- Ausfall-Meldungen
let al = null, alErr = '', alBusy = false;
const KIND = { alarm: ['Störung', 'short'], ok: ['Entwarnung', 'earn'], test: ['Test', 'div'], hint: ['Hinweis', 'div'] };
const chTxt = (ch) => Object.entries(ch ?? {}).map(([k, v]) => `${esc(k === 'posteingang' ? 'Posteingang' : k === 'mail' ? 'E-Mail' : k === 'taby' ? 'Taby' : k)}: ${esc(v)}`).join(' · ');

export function sysAlertsHtml() { return `<div class="sys-al" aria-live="polite">${alBody()}</div>`; }

function alBody() {
  const head = `<div class="admin-actions"><button type="button" class="btn ghost small" data-a="sysAlTest" ${alBusy ? 'disabled aria-busy="true"' : ''}>${icon('bell')} ${alBusy ? 'Sende …' : 'Testmeldung senden'}</button>
    <button type="button" class="btn ghost small" data-a="sysAlReload">Aktualisieren</button></div>`;
  if (alErr) return `${head}<p class="err-line">${esc(alErr)}</p>`;
  if (!al) return `${head}<p class="muted small">Lade …</p>`;
  const ways = [al.mail ? 'E-Mail' : null, al.taby ? 'Taby' : null, 'Posteingang'].filter(Boolean).join(', ');
  const act = al.active.length
    ? `<ul class="sys-al-active">${al.active.map((a) => `<li><span class="badge-s short">${esc(a.title)}</span> ${esc(a.text)} <small class="muted">seit ${ago(a.since)}${a.sentAt ? ` · gemeldet ${ago(a.sentAt)}` : ' · noch nicht gemeldet'}</small></li>`).join('')}</ul>`
    : `<p class="sys-al-ok small">${icon('check')} Keine Störung – alles läuft.</p>`;
  const log = al.log.length
    ? `<ul class="plain sys-al-log">${al.log.map((e) => { const [t, c] = KIND[e.kind] ?? [e.kind, '']; return `<li><span class="badge-s ${c}">${esc(t)}</span> <span class="small">${esc(e.text)}</span><small class="block muted">${when(e.ts)}${e.ch && Object.keys(e.ch).length ? ` · ${chTxt(e.ch)}` : ''}</small></li>`; }).join('')}</ul>`
    : '<p class="muted small">Noch keine Meldungen verschickt.</p>';
  return `${head}
    <p class="small">${al.enabled ? `Aktiv · Wege: <b>${esc(ways)}</b> · dieselbe Meldung höchstens alle ${int(al.repeatH)} Std.${al.recovery ? ' · mit Entwarnung' : ''}` : '<b>Ausgeschaltet</b> (Einstellungen → Datenpflege → Ausfall-Meldungen)'}</p>
    ${act}
    <details class="sys-al-more"><summary>Letzte Meldungen (${int(al.log.length)})</summary>${log}</details>
    <p class="muted small">Geprüft wird jede Minute: Sicherung außer Haus, Wiederherstellungsprobe, freier Speicher, Erreichbarkeit des Sprachmodells, Fehler und Dauer des Spieltakts. Fällt der ganze Server aus, meldet ein externer Wächter über <code>/healthz</code> (siehe docs/BETRIEB.md).</p>`;
}
function alPaint() { for (const el of $$('.sys-al')) el.innerHTML = alBody(); }

export async function loadSysAlerts() {
  try { al = await api('/api/admin/sysalerts'); alErr = ''; } catch (e) { alErr = e.message; }
  alPaint();
}

export async function sysAlertsAction(act) {
  if (act === 'sysAlReload') return loadSysAlerts();
  if (act !== 'sysAlTest' || alBusy) return;
  alBusy = true; alPaint();
  try {
    const r = await api('/api/admin/sysalerts/test', { method: 'POST' });
    al = r.view;
    toast(chTxt(r.result) || 'Verschickt.', 'ok', { title: 'Testmeldung verschickt' });
  } catch (e) { toast(e.message, 'err'); }
  alBusy = false; alPaint();
}

// ---------------------------------------------------------------- Mehrfachkonten
// Je Paar: Punktwert mit Begründung, Markierung (gesehen/okay) und Anschluss-Freigabe (Freigeben mit Frist, Ablehnen,
// Aufheben). Anträge der Spieler stehen oben; Anschlüsse mit vielen Konten erscheinen als Gruppe.
let mu = null, muErr = '', showOk = false;
/** offene Kontenpaare für den Statuskopf (adminhead.js) */
export const multiOpen = () => mu?.open ?? 0;
const MARK = { gesehen: ['gesehen', 'halt'], okay: ['okay', 'earn'] };
const scoreCls = (s) => (s >= 70 ? 'hi' : s >= 45 ? 'mid' : 'lo');
const untilTxt = (a) => (a.until ? `bis ${when(a.until)}` : 'unbefristet');
const hidden = (p) => p.mark?.mark === 'okay' || !!p.allow;

export function multiHtml() { return `<div class="card" id="multiAdmin"><h2 class="card-h"><span class="mu-title">${icon('users')} Mehrfachkonten <span class="badge-s short" id="multiCount" ${mu?.open ? '' : 'hidden'}>${int(mu?.open ?? 0)}</span></span> <button type="button" class="btn ghost small" data-a="guardReload">Aktualisieren</button></h2><div class="body mu-body">${muBody()}</div></div>`; }

function pairHtml(p) {
  const m = p.mark ? MARK[p.mark.mark] : null;
  const names = `${p.a.name} und ${p.b.name}`;
  const state = p.allow
    ? `<span class="badge-s earn">${p.allow.via === 'gruppe' ? `Anschluss „${esc(p.allow.label)}“` : 'freigegeben'}</span><small class="muted">${esc(untilTxt(p.allow))}${p.allow.by ? `, ${esc(p.allow.by)}` : ''}</small>`
    : p.request ? '<span class="badge-s mu-req-b">Antrag</span>'
      : m ? `<span class="badge-s ${m[1]}">${esc(m[0])}</span><small class="muted">${esc(p.mark.by)}, ${ago(p.mark.ts)}</small>` : p.wasMarked ? '<span class="badge-s short">wieder auffällig</span>' : '<span class="badge-s">neu</span>';
  const req = p.request ? `<div class="mu-req small"><b>Beide beantragen eine Freigabe</b> <span class="muted">(${ago(p.request.ts)})</span><ul>${p.request.reasons.map((r) => `<li>${esc(r.name)}: ${esc(r.reason)}${r.text ? ` – „${esc(r.text)}“` : ''}</li>`).join('')}</ul></div>` : '';
  const rej = p.rejected && !p.allow ? `<p class="small muted mu-rej">Zuletzt abgelehnt ${ago(p.rejected.ts)} von ${esc(p.rejected.by)}: ${esc(p.rejected.why)}</p>` : '';
  const k = `data-key="${esc(p.key)}" data-names="${esc(names)}"`;
  return `<li class="mu-pair${p.mark ? ` is-${esc(p.mark.mark)}` : ''}${p.allow ? ' is-allowed' : ''}${p.request ? ' is-request' : ''}">
      <div class="mu-top"><span class="mu-score ${scoreCls(p.score)}" aria-label="${int(p.score)} Punkte">${int(p.score)}</span>
        <b class="mu-names">${esc(p.a.name)}${p.a.banned ? ' <span class="badge-s short">gesperrt</span>' : ''} <span class="muted">und</span> ${esc(p.b.name)}${p.b.banned ? ' <span class="badge-s short">gesperrt</span>' : ''}</b>
        ${state}</div>
      ${req}
      <ul class="mu-sig small">${p.signals.map((s) => `<li><span class="mu-pts">+${int(s.pts)}</span> ${esc(s.label)}${s.detail ? ` <span class="muted">– ${esc(s.detail)}</span>` : ''}</li>`).join('')}</ul>
      ${rej}
      <div class="row-actions">
        ${p.ip && !p.allow ? `<button type="button" class="btn small" data-a="guardAllow" ${k}>Freigeben …</button>` : ''}
        ${p.request ? `<button type="button" class="btn ghost small" data-a="guardReject" ${k}>Ablehnen …</button>` : ''}
        ${p.allow?.via === 'paar' ? `<button type="button" class="btn ghost small" data-a="guardRevoke" ${k}>Freigabe aufheben</button>` : ''}
        ${!p.allow && p.mark?.mark !== 'gesehen' ? `<button type="button" class="btn ghost small" data-a="guardMark" data-mark="gesehen" ${k}>Gesehen</button>` : ''}
        ${!p.allow && p.mark?.mark !== 'okay' ? `<button type="button" class="btn ghost small" data-a="guardMark" data-mark="okay" ${k}>Okay</button>` : ''}
        ${p.mark ? `<button type="button" class="btn ghost small" data-a="guardMark" data-mark="" ${k}>Markierung entfernen</button>` : ''}
      </div></li>`;
}

function groupHtml(g) {
  const label = g.allow ? `Anschluss „${g.allow.label}“` : `Anschluss mit ${int(g.n)} Konten`;
  return `<li class="mu-pair mu-group${g.allow ? ' is-allowed' : ''}">
      <div class="mu-top"><span class="mu-score lo" aria-label="${int(g.n)} Konten">${int(g.n)}</span>
        <b class="mu-names">${esc(label)}</b>
        ${g.allow ? `<span class="badge-s earn">freigegeben</span><small class="muted">${esc(untilTxt(g.allow))}, ${esc(g.allow.by)}${g.allow.out ? ` · ${int(g.allow.out)} ${g.allow.out === 1 ? 'Paar' : 'Paare'} wegen neuer Auffälligkeiten ausgenommen` : ''}</small>` : '<span class="badge-s">Gruppe</span>'}</div>
      <p class="small">${int(g.n)} Konten am selben Anschluss${g.folded ? ` · ${int(g.folded)} ${g.folded === 1 ? 'Paar' : 'Paare'} nur mit diesem Signal hier zusammengefasst` : ''}. Typisch für Schule, Uni, Wohnheim oder Firma.</p>
      <details class="small"><summary>Konten zeigen</summary><p class="mu-gnames">${g.names.map(esc).join(', ')}</p></details>
      <div class="row-actions">
        ${g.allow ? `<button type="button" class="btn ghost small" data-a="guardGroupRevoke" data-group="${esc(g.id)}" data-names="${esc(g.allow.label)}">Freigabe aufheben</button>`
    : `<button type="button" class="btn small" data-a="guardGroupAllow" data-group="${esc(g.id)}" data-n="${int(g.n)}">Ganzen Anschluss freigeben …</button>`}
      </div></li>`;
}

function muBody() {
  if (muErr) return `<p class="err-line">${esc(muErr)}</p>`;
  if (!mu) return '<p class="muted">Lade …</p>';
  const head = mu.enabled
    ? `<p class="small">Hinweise, keine Sperre: Kontenpaare ab <b>${int(mu.minScore)}</b> Punkten, dazu gemeldete Paare vom selben Anschluss und Anträge. Gespeichert werden nur Hashes und Zeitpunkte (${int(mu.keepDays)} Tage, derzeit ${int(mu.stored.events)} Einträge zu ${int(mu.stored.accounts)} Konten). Ein als „okay“ markiertes Paar meldet sich erst wieder, wenn sein Punktwert deutlich steigt.</p>
      <p class="small">${mu.notify ? 'Neue Paare vom selben Anschluss kommen einmal als Nachricht in den Posteingang.' : 'Nachrichten über neue Paare sind ausgeschaltet.'} ${mu.requestsOn ? 'Spieler sehen einen Hinweis (ohne Namen) und können eine Freigabe beantragen.' : 'Anträge durch Spieler sind ausgeschaltet.'}${mu.requests ? ` <b>${int(mu.requests)} ${mu.requests === 1 ? 'Antrag wartet' : 'Anträge warten'}.</b>` : ''}</p>`
    : '<p class="small"><b>Ausgeschaltet</b> (Einstellungen → Aufsicht &amp; Sicherheit → Mehrfachkonten).</p>';
  const hidN = mu.pairs.filter(hidden).length;
  const list = mu.pairs.filter((p) => showOk || !hidden(p));
  const groups = mu.groups ?? [];
  // Anträge und höchste Punktzahl zuerst; lange Listen gekürzt, Erklärung eingeklappt
  const cap = capList('multi', [...list].sort((a, b) => (!!b.request - !!a.request) || b.score - a.score), 6);
  return `${mu.enabled ? fold('muHelp', 'Wie die Erkennung arbeitet', head) : head}
    ${list.length ? `<ul class="plain mu-list">${cap.shown.map(pairHtml).join('')}</ul>${cap.btn}` : '<p class="muted">Keine auffälligen Kontenpaare.</p>'}
    ${hidN ? `<button type="button" class="link-btn small" data-a="guardShowOk">${showOk ? 'Freigegebene und als okay markierte ausblenden' : `${int(hidN)} freigegebene oder als okay markierte zeigen`}</button>` : ''}
    ${groups.length ? `<h3 class="mu-h">Anschlüsse mit vielen Konten <small class="muted">ab ${int(mu.groupMin)} Konten</small></h3><ul class="plain mu-list">${groups.map(groupHtml).join('')}</ul>` : ''}
    <details class="small mu-how"><summary>Woran Mehrfachkonten erkannt werden – und was eine Freigabe bewirkt</summary><ul>${Object.values(mu.signals ?? {}).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      <p class="muted">Ein einzelnes Signal ist selten ein Beweis (Familie, WG, Schule, Mobilfunk). Erst mehrere zusammen ergeben einen hohen Punktwert. Sperren nur nach eigener Prüfung, z. B. über die Spielerliste.</p>
      <p class="muted"><b>Freigeben</b> hebt nur die Sperren wegen des gleichen Anschlusses auf: Einladungs-Bonus, Firmenverträge, Aktionärsanträge, Abwerben und die Meldung der Börsenaufsicht über Handel vom selben Anschluss. Werte-Verschiebung, Fonds, Battle-Absprachen, Geräte und gekoppelte Anmeldungen zählen weiter. Kommt Werte-Verschiebung, Fonds oder Battle neu dazu oder steigt der Punktwert ohne den Anschluss um 20, fällt die Freigabe von selbst weg und du bekommst eine Nachricht.</p>
      <p class="muted"><b>Anträge:</b> Spieler sehen nur „Ein anderes Konto spielt von deinem Anschluss“ – nie einen Namen. Ein Antrag erscheint hier erst, wenn beide Konten beantragt haben. Beim Ablehnen bekommen beide eine neutrale Nachricht; deine Begründung steht nur im Audit-Log.</p>
      <p class="muted"><b>Gruppen:</b> Ab ${int(mu.groupMin ?? 5)} Konten an einem Anschluss (einstellbar) erscheint er als Gruppe. Eine Freigabe mit Bezeichnung gilt für alle Paare dort; jedes Paar kann trotzdem einzeln wegen neuer Auffälligkeiten herausfallen.</p></details>`;
}
function muPaint() {
  for (const el of $$('#multiAdmin .mu-body')) el.innerHTML = muBody();
  for (const b of $$('#multiCount')) { b.hidden = !mu?.open; b.textContent = String(mu?.open ?? 0); }
}

export async function loadMulti() {
  try { mu = await api('/api/admin/multi'); muErr = ''; } catch (e) { muErr = e.message; }
  muPaint();
}

/** kleiner Dialog: Frist (und optional Bezeichnung oder Begründung); liefert die Werte oder null */
function muForm({ title, text, until = false, label = false, why = false, ok }) {
  return new Promise((resolve) => {
    const opts = Object.entries(mu?.until ?? { saison: 'bis Saisonende', '30d': '30 Tage', immer: 'unbefristet' });
    const { el, close } = openModal(`
      <h2>${esc(title)}</h2><p class="small">${esc(text)}</p>
      <form id="muForm" novalidate>
        ${label ? '<div class="field"><label for="muLabel">Bezeichnung (z. B. Schule, Wohnheim, Firma)</label><input id="muLabel" maxlength="40" autocomplete="off" required></div>' : ''}
        ${until ? `<fieldset><legend>Gültig</legend>${opts.map(([k, v], i) => `<label class="check"><input type="radio" name="muUntil" value="${esc(k)}" ${i === 0 ? 'checked' : ''}> ${esc(v)}</label>`).join('')}</fieldset>` : ''}
        ${why ? '<div class="field"><label for="muWhy">Kurze Begründung (nur fürs Protokoll, die Spieler sehen sie nicht)</label><input id="muWhy" maxlength="200" autocomplete="off" required></div>' : ''}
        <p class="err-line" id="muErr" role="alert"></p>
        <div class="dlg-actions"><button type="button" class="btn ghost" data-r="no">Abbrechen</button><button type="submit" class="btn${why ? ' sell' : ''}">${esc(ok)}</button></div>
      </form>`, { label: title, onClose: (v) => resolve(v ?? null) });
    el.querySelector('[data-r="no"]').addEventListener('click', () => close(null));
    el.querySelector('#muForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = { until: el.querySelector('input[name="muUntil"]:checked')?.value, label: el.querySelector('#muLabel')?.value.trim(), why: el.querySelector('#muWhy')?.value.trim() };
      if (label && (v.label ?? '').length < 2) { el.querySelector('#muErr').textContent = 'Bitte eine Bezeichnung angeben.'; return; }
      if (why && (v.why ?? '').length < 3) { el.querySelector('#muErr').textContent = 'Bitte kurz begründen.'; return; }
      close(v);
    });
  });
}

async function muPost(url, body, msg) {
  try { mu = await api(url, { method: 'POST', body }); toast(msg, 'ok'); } catch (e) { toast(e.message, 'err'); }
  muPaint();
}

export async function multiAction(act, a) {
  if (act === 'guardReload') return loadMulti();
  if (act === 'guardShowOk') { showOk = !showOk; muPaint(); return; }
  const d = a.dataset;
  if (act === 'guardAllow') {
    const v = await muForm({ title: `Anschluss von ${d.names} freigeben?`, text: 'Hebt die Sperren wegen des gleichen Anschlusses auf (Einladungs-Bonus, Firmenverträge, Aktionärsanträge, Börsenaufsicht). Werte-Verschiebung und Absprachen zählen weiter; dann fällt die Freigabe von selbst weg.', until: true, ok: 'Freigeben' });
    if (v) await muPost('/api/admin/multi/allow', { key: d.key, until: v.until }, 'Freigegeben – beide bekommen eine Nachricht.');
    return;
  }
  if (act === 'guardReject') {
    const v = await muForm({ title: `Antrag von ${d.names} ablehnen?`, text: 'Beide bekommen eine neutrale Nachricht ohne deine Begründung. Die Einschränkungen bleiben bestehen.', why: true, ok: 'Ablehnen' });
    if (v) await muPost('/api/admin/multi/reject', { key: d.key, why: v.why }, 'Abgelehnt.');
    return;
  }
  if (act === 'guardRevoke') {
    if (await ask({ title: `Freigabe für ${d.names} aufheben?`, text: 'Die Sperren wegen des gleichen Anschlusses gelten sofort wieder. Die Spieler bekommen keine Nachricht.', ok: 'Aufheben', danger: true })) await muPost('/api/admin/multi/revoke', { key: d.key }, 'Freigabe aufgehoben.');
    return;
  }
  if (act === 'guardGroupAllow') {
    const v = await muForm({ title: `Anschluss mit ${d.n} Konten freigeben?`, text: 'Gilt für alle Paare an diesem Anschluss (nur das Signal „gleicher Anschluss“). Jedes Paar fällt einzeln heraus, wenn Werte-Verschiebung, Fonds oder Battle-Absprachen dazukommen. Alle Konten dort bekommen eine Nachricht mit der Bezeichnung.', label: true, until: true, ok: 'Freigeben' });
    if (v) await muPost('/api/admin/multi/allow', { group: d.group, label: v.label, until: v.until }, 'Anschluss freigegeben.');
    return;
  }
  if (act === 'guardGroupRevoke') {
    if (await ask({ title: `Freigabe „${d.names}“ aufheben?`, text: 'Die Sperren wegen des gleichen Anschlusses gelten für alle Konten dort sofort wieder.', ok: 'Aufheben', danger: true })) await muPost('/api/admin/multi/revoke', { group: d.group }, 'Freigabe aufgehoben.');
    return;
  }
  if (act !== 'guardMark') return;
  const mark = d.mark || null;
  if (mark === 'okay' && !(await ask({ title: `${d.names} als okay markieren?`, text: 'Das Paar wird ausgeblendet, bis sein Punktwert deutlich steigt. Achtung: „okay“ hebt keine Sperren auf – dafür „Freigeben“ nutzen.', ok: 'Okay' }))) return;
  await muPost('/api/admin/multi/mark', { key: d.key, mark }, 'Gespeichert.');
}
