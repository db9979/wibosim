// Admin-Bereich „Übersicht“: Phase und Handelstag im Kopf, Kennzahlen, Update-Hinweis und KI-Status.
import { api } from './net.js';
import { esc, $, int, num, eur, when, countdown } from './util.js';
import { dayLbl, setDayDates } from './days.js';
import { sysWarnHtml } from './sysbackup.js';
import { A, render } from './adminbase.js';
import { inviteStatsHtml } from './adminplayers.js';
import { areaHead, attentionItems, attentionListHtml } from './adminhead.js';

const PHASE = { closed: 'Börse geschlossen', preopen: 'Vorbörse', opening: 'Eröffnungsauktion', continuous: 'Fortlaufender Handel', closing: 'Schlussauktion' };

function updateHtml(u) {
  if (!u) return '';
  let txt;
  if (u.available) txt = `<span class="gold-t"><b>Neuere Version auf GitHub:</b> ${esc(u.latest)}${u.latestMessage ? ` – „${esc(u.latestMessage)}“` : ''}${u.latestDate ? ` (${when(Date.parse(u.latestDate))})` : ''}.</span> Mit automatischem Update wird sie in wenigen Minuten eingespielt (sobald das Image gebaut ist), sonst auf dem Pi <code>./scripts/deploy-pi.sh</code> ausführen.`;
  else if (u.latest) txt = '<span class="up">Aktuell – das ist der neueste Stand auf GitHub.</span>';
  else txt = `<span class="muted">Update-Prüfung: ${esc(u.error ?? 'noch nicht gelaufen')}</span>`;
  return `<p class="small" style="margin-top:10px">${txt} <button type="button" class="btn ghost" data-a="updateCheck">Jetzt prüfen</button> <button type="button" class="btn ghost" data-act="changelog">Änderungsprotokoll</button></p>`;
}

// ================================================================ Übersicht
export async function loadOverview() {
  A.ov = await api('/api/admin/overview');
  const ph = A.ov.phase;
  $('#aPhase').dataset.phase = ph.phase;
  $('#aPhaseLbl').textContent = PHASE[ph.phase] ?? ph.label;
  setDayDates(A.ov.dayDates);
  // gespielt wird nur in Echtzeit; die interne schnelle Uhr (Tests, Messungen) wird eigens ausgewiesen
  $('#aPhaseSub').textContent = `${dayLbl(A.ov.day, { wd: true })}${ph.timeMode && ph.timeMode !== 'realtime' ? ` · Entwickler-Uhr (${{ turbo: 'Turbo', hybrid: 'Hybrid' }[ph.timeMode] ?? ph.timeMode})` : ''}`;
  render();
}

export function overviewHtml() {
  const m = A.ov.macro;
  const online = A.ov.players.filter((p) => p.online).length;
  // Statuskopf mit „Als Nächstes“, darunter alle Hinweise nach Ampel; die Kennzahlen des Servers sind Nachschlagewerk
  return `${areaHead('overview')}${sysWarnHtml(A.ov.sysWarnings)}
    <div class="card" id="ovAtt"><h2 class="card-h">Lage <span class="muted small">Warnungen zuerst</span></h2><div class="body">${attentionListHtml(attentionItems())}</div></div>
    <div class="card"><h2 class="card-h">Server</h2><div class="body"><div class="kpis big">
      <div><small>Spieler</small><b>${int(A.ov.players.length)}</b></div>
      <div><small>Verbindungen</small><b>${int(A.ov.online)}</b><small>${int(online)} Spieler online</small></div>
      <div><small>Saison</small><b>${int(A.ov.season.n)}</b><small>endet ${when(A.ov.season.endsAt)}</small></div>
      <div><small>Handelstag</small><b>${int(A.ov.day)}</b></div>
      <div><small>Phase</small><b class="small">${esc(PHASE[A.ov.phase.phase] ?? A.ov.phase.phase)}</b><small>bis ${when(A.ov.phase.endsAt)}</small></div>
      <div><small>Laufzeit</small><b>${countdown(A.ov.uptime * 1000)}</b></div>
      <div><small>Speicher</small><b>${int(A.ov.memoryMb)} MB</b></div>
      <div><small>Taktdauer</small><b>${num(A.ov.tickMs, 1)} ms</b></div>
      <div><small>E-Mail</small><b class="small">${A.ov.mailEnabled ? 'eingerichtet' : 'aus'}</b></div>
      <div><small>Version</small><b class="small">${esc(A.ov.version?.label ?? '–')}</b>${A.ov.version?.builtAt ? `<small>gebaut ${when(Date.parse(A.ov.version.builtAt))}</small>` : ''}</div>
    </div>${updateHtml(A.ov.update)}</div></div>
    <div class="grid2">
      <div class="card"><h2 class="card-h">Konjunktur</h2><div class="body"><dl class="kv">
        <dt>Leitzins</dt><dd>${num(m.rate, 2)} %</dd><dt>Inflation</dt><dd>${num(m.inflation, 1)} %</dd><dt>BIP</dt><dd>${num(m.gdp, 1)} %</dd>
        <dt>Arbeitslosigkeit</dt><dd>${num(m.unemployment, 1)} %</dd><dt>Stimmung</dt><dd>${num(m.sentiment * 100, 0)}</dd>
        <dt>Szenario</dt><dd>${esc(A.ov.scenario?.title ?? '–')}</dd><dt>Rating</dt><dd>${esc(A.ov.government?.budget?.rating ?? '–')}</dd></dl></div></div>
      <div class="card"><h2 class="card-h">Letzte Aufsichtsfälle <button type="button" class="btn ghost small" data-goto="moderation" data-goanchor="modCases">Alle</button></h2><div class="body">${A.ov.cases.slice(0, 6).map((c) => `<p class="small">${when(c.ts)} – <b>${esc(c.name)}</b>: ${esc(c.text)} ${c.fine ? `(${eur(c.fine)})` : '(Verwarnung)'}</p>`).join('') || '<p class="muted">Keine.</p>'}</div></div>
      ${inviteStatsHtml(A.ov.invites)}
      ${kiStatusHtml(A.ov.newsAnalysis?.hub)}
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
