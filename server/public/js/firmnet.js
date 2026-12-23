// Spielerfirmen: Einfluss statt Geld – Wirtschaftsrat (Karte in der Unternehmer-Rangliste, Abzeichen am Profil),
// Mentoring und Liefernetz (Bereich Geschäft → Partner, öffentliche Firmenansicht). Regeln auf dem Server
// (firmnet.js); hier nur Darstellung und Rückfragen.
import { request } from './net.js';
import { toast, ask } from './ui.js';
import { S, changed } from './state.js';
import { esc, int, num, player, plural } from './util.js';
import { card, help, mio, kEur, levelE } from './firmfmt.js';
import { dayLbl } from './days.js';

const pctK = (k) => `${num(k * 100, 2)} %`;
const ROLE = { liefert: 'liefert an', bezieht: 'bezieht von' };

// ================================================================ Meine Firma → Geschäft → Partner
/** Mentoring und Liefernetz der eigenen Firma */
export function netPartnerHtml(f) {
  const n = f?.net;
  if (!n) return '';
  return `${councilHint(n)}${mentorHtml(f, n)}${supplyHtml(n)}`;
}

function councilHint(n) {
  if (!n.council) return '';
  return card('fnet-rat', 'Wirtschaftsrat', `<p class="small">Du gehörst in Saison ${int(n.council.season)} dem <b>Wirtschaftsrat von Wiborien</b> an. ${n.council.canPropose ? 'Du kannst einmal eine Vorlage direkt ins Parlament einbringen.' : `Deine Vorlage: „${esc(n.council.proposal)}“.`}</p>
    <p><button type="button" class="btn small ghost" data-act="view" data-view="fortschritt" data-tab="firmen">Zum Wirtschaftsrat</button></p>`);
}

function mentorHtml(f, n) {
  const m = n.mentor;
  if (!m) return '';
  const parts = [];
  if (m.mentor) {
    parts.push(`<p>Mentor: ${player(m.mentor.name)} (<b>${esc(m.mentor.firm)}</b>) seit ${esc(dayLbl(m.mentor.since, { year: false }))} · ${int(m.mentor.reports)} gemeinsame${m.mentor.reports === 1 ? 'r' : ''} Quartalsbericht${m.mentor.reports === 1 ? '' : 'e'}</p>
      ${m.mentor.tips.length ? `<h3 class="h4">Tipps aus den Kennzahlen des Mentors</h3><ul class="firm-dec">${m.mentor.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <p class="small muted">Mit Mentor ist der Bewerberpool für Schlüsselpersonen etwas stärker (je Rolle eine Stufe beim schwächsten Bewerber).</p>
      ${f.isFounder ? `<p><button type="button" class="btn small ghost" data-act="fnetEnd" data-id="${esc(m.mentor.id)}">Mentoring beenden</button></p>` : ''}`);
  } else if (m.reqOut) {
    parts.push(`<p class="small">Anfrage an ${player(m.reqOut.to)} gestellt – wartet auf Antwort. ${f.isFounder ? `<button type="button" class="btn small ghost" data-act="fnetWithdraw" data-id="${esc(m.reqOut.id)}">Zurückziehen</button>` : ''}</p>`);
  } else if (f.isFounder && f.status === 'startup' && m.candidates.length) {
    parts.push(`<form id="firmMentorForm" class="firm-form"><div class="field"><label for="fnetTo">Mentor anfragen</label><select id="fnetTo">${m.candidates.map((c) => `<option value="${esc(c.symbol)}">${esc(c.founder)} – ${esc(c.name)} (${esc(c.sectorName)}${c.status === 'listed' ? ', an der Börse' : ''})</option>`).join('')}</select></div>
      <div class="row-actions"><button type="submit" class="btn">Anfragen</button></div></form>`);
  } else if (f.status === 'startup') parts.push('<p class="muted small">Gerade kann kein Gründer eine weitere nicht notierte Firma betreuen.</p>');
  if (m.canMentor) {
    parts.push(`<h3 class="h4">Als Mentor <span class="muted small">${int(m.mentees.length)} von ${int(m.max)}</span></h3>${m.mentees.length ? `<ul class="firm-dec">${m.mentees.map((x) => `<li>${player(x.mentee)} – ${esc(x.firm)}${f.isFounder ? ` <button type="button" class="btn small ghost" data-act="fnetEnd" data-id="${esc(x.id)}">Beenden</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">Noch kein Mentee. Nicht notierte Firmen anderer Spieler können dich anfragen.</p>'}
      ${m.reqsIn.map((r) => `<div class="firm-proj"><p><b>${esc(r.from)}</b> bittet um Begleitung für ${esc(r.firm)}.</p>${f.isFounder ? `<div class="row-actions"><button type="button" class="btn small" data-act="fnetAns" data-op="accept" data-id="${esc(r.id)}">Annehmen</button><button type="button" class="btn small ghost" data-act="fnetAns" data-op="decline" data-id="${esc(r.id)}">Ablehnen</button></div>` : ''}</div>`).join('')}`);
  } else if (f.status !== 'startup' && m.why) parts.push(`<p class="muted small">${esc(m.why)}.</p>`);
  if (m.done.length) parts.push(`<p class="small muted">Erfolge: ${m.done.map((d) => `${esc(d.firm)} (Saison ${int(d.season)}, als ${esc(d.role)}${d.counted ? '' : ', nicht gewertet'})`).join(' · ')}</p>`);
  return card('fnet-mentor', 'Mentoring', `${parts.join('')}
    ${help(`Wer seit einer früheren Saison eine Firma führt oder an der Börse ist, kann höchstens ${int(m.max)} nicht notierte Firmen anderer Spieler begleiten. Gelingt der Börsengang nach mindestens einem gemeinsamen Quartalsbericht, gibt es für beide einen Erfolg und für den Mentor Karrierepunkte (nur Ansehen, kein Geld). Konten vom selben Anschluss können sich nicht gegenseitig betreuen.`)}`);
}

function supplyHtml(n) {
  const x = n.supply;
  if (!x) return '';
  const rows = x.rows.length ? `<ul class="firm-dec">${x.rows.map((r) => `<li>Ihr ${esc(ROLE[r.role] ?? r.role)} <b>${esc(r.partner)}</b>${r.partnerSector ? ` (${esc(r.partnerSector)})` : ''} – ${r.chain ? '<span class="badge-s earn">Lieferkette</span>' : '<span class="badge-s">ohne Lieferkette</span>'} · noch ${int(r.left)} ${plural(r.left, 'Quartal', 'Quartale')}${r.beyondSeason ? ' · läuft über die Saison hinaus' : ''}</li>`).join('')}</ul>` : '<p class="muted small">Keine Lieferverträge. Vorschläge macht ihr oben unter „Partner“.</p>';
  const hit = x.hit ? `<p class="small down">Ausfall durch die Insolvenz von ${esc(x.hit.from)} (${esc(dayLbl(x.hit.day, { year: false }))}).</p>` : '';
  return card('fnet-netz', 'Liefernetz', `${rows}
    <p class="small">Aufschlag aus passenden Lieferketten: <b>${kEur(x.bonus, { d: 2 })}</b>${levelE() ? ` (höchstens ${mio(x.max * levelE())} je Quartal)` : ` (höchstens ${pctK(x.max)})`}.</p>${hit}
    ${help(`Passen die Branchen entlang der Lieferketten Wiboriens (zum Beispiel Energie an Industrie), wirkt ein Liefervertrag stärker: ein kleiner Aufschlag auf den Gewinn beider Seiten und beim Lieferanten Umsatz aus den Lieferungen (höchstens ${int(x.revPct)} % des Quartalsumsatzes). Verträge laufen über den Saisonwechsel weiter. Wird ein Partner insolvent, kostet der Ausfall höchstens ${x.hitCapE ? `${mio(x.hitCapE)} (${num(x.hitCap, 1)} % des Eigenkapitals)` : `${num(x.hitCap, 1)} % des Eigenkapitals`}.`, 'Lieferketten')}`);
}

// ================================================================ Öffentliche Firmenansicht
export function netPubHtml(f, sec) {
  const x = f?.net;
  if (!x) return '';
  const parts = [];
  if (x.council) parts.push('<p class="small"><span class="badge-s earn">Wirtschaftsrat</span> Der Gründer gehört dem Wirtschaftsrat von Wiborien an.</p>');
  if (x.mentor) parts.push(`<p class="small">Mentor: ${player(x.mentor)}</p>`);
  if (x.mentees.length) parts.push(`<p class="small">Begleitet als Mentor: ${x.mentees.map((m) => player(m)).join(', ')}</p>`);
  if (x.supply.length) parts.push(`<ul class="plain small">${x.supply.map((c) => `<li>${esc(ROLE[c.role] ?? c.role)} ${c.symbol ? `<button type="button" class="linkish" data-act="firmPub" data-sym="${esc(c.symbol)}">${esc(c.partner)}</button>` : esc(c.partner)}${c.chain ? ' <span class="badge-s earn">Lieferkette</span>' : ''} · noch ${int(c.left)} ${plural(c.left, 'Quartal', 'Quartale')}</li>`).join('')}</ul>`);
  if (!parts.length) return '';
  return typeof sec === 'function' ? sec('netz', 'Netzwerk', parts.join('')) : `<div class="fd-pub">${parts.join('')}</div>`;
}

// ================================================================ Unternehmer-Rangliste → Wirtschaftsrat
export function councilHtml(r) {
  const v = r?.council;
  if (!v?.on) return '';
  const c = v.council;
  if (!c) return `<h3 class="h4">Wirtschaftsrat von Wiborien</h3><p class="muted small">Zum Saisonwechsel bilden die besten ${int(v.size)} Unternehmer der Rangliste den Wirtschaftsrat für die nächste Saison.</p>`;
  const mine = v.mine;
  const form = mine?.canPropose ? `<form id="firmCouncilForm" class="firm-form"><div class="row2">
      <div class="field"><label for="fcrTpl">Maßnahme</label><select id="fcrTpl">${v.templates.map((t) => `<option value="${esc(t.id)}">${esc(t.label)} (${t.eff > 0 ? '+' : '−'}${num(Math.abs(t.eff) * 100, 1)} % Gewinn der Branche)</option>`).join('')}</select></div>
      <div class="field"><label for="fcrSec">Branche</label><select id="fcrSec">${v.sectors.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></div></div>
      <p class="small muted">Fördernde Maßnahmen für die eigene Branche (${esc(mine.sectorName)}) sind ausgeschlossen. Über die Vorlage stimmen Parlament und Länderkammer wie über jede andere ab.</p>
      <div class="row-actions"><button type="submit" class="btn">Ins Parlament einbringen</button></div></form>` : '';
  const hist = v.history?.length ? `<p class="small muted">Frühere Räte: ${v.history.map((h) => `Saison ${int(h.season)}: ${h.members.map((m) => esc(m.name)).join(', ')}`).join(' · ')}</p>` : '';
  return `<h3 class="h4">Wirtschaftsrat von Wiborien <span class="muted small">Saison ${int(c.season)}</span></h3>
    <ul class="firm-dec">${c.members.map((m) => `<li>${player(m.name)} <span class="muted small">${esc(m.firm)} · Platz ${int(m.rank)} in Saison ${int(c.from)}</span>${m.proposal ? ` – Vorlage „${esc(m.proposal.title)}“ <span class="badge-s">${esc(m.proposal.state ?? '')}</span>` : ''}</li>`).join('')}</ul>
    <details class="firm-help"><summary>Sitzungsprotokoll${c.minutes.ki ? ' <span class="muted small">(KI-Text)</span>' : ''}</summary><p class="small">${esc(c.minutes.text)}</p>${c.minutes.add.map((a) => `<p class="small">${esc(a)}</p>`).join('')}</details>
    ${form}${hist}`;
}

// ================================================================ Profil
export function netBadgeHtml(net) {
  if (!net) return '';
  const out = [];
  if (net.council) out.push(`<span class="ach-chip" title="${esc(`Mitglied des Wirtschaftsrats in Saison ${net.council.season}`)}">Wirtschaftsrat</span>`);
  if (net.mentees) out.push(`<span class="ach-chip" title="Begleitet nicht notierte Firmen anderer Spieler">Mentor (${int(net.mentees)})</span>`);
  if (net.mentorIpos) out.push(`<span class="ach-chip" title="Börsengänge betreuter Firmen">${int(net.mentorIpos)} ${plural(net.mentorIpos, 'Mentee', 'Mentees')} an der Börse</span>`);
  return out.length ? `<div class="ach-row">${out.join('')}</div>` : '';
}

// ================================================================ Aktionen
export function initFirmNet({ run }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act^="fnet"]');
    if (!a || a.disabled) return;
    const d = a.dataset;
    if (d.act === 'fnetAns') run('firmMentor', { op: d.op, id: d.id }, d.op === 'accept' ? 'Mentoring zugesagt.' : 'Anfrage abgelehnt.');
    else if (d.act === 'fnetWithdraw') run('firmMentor', { op: 'withdraw', id: d.id }, 'Anfrage zurückgezogen.');
    else if (d.act === 'fnetEnd') { if (await ask({ title: 'Mentoring beenden?', text: 'Tipps und der stärkere Bewerberpool entfallen. Ein späterer Börsengang zählt dann nicht mehr für den Mentor.', ok: 'Beenden', danger: true })) run('firmMentor', { op: 'end', id: d.id }, 'Mentoring beendet.'); }
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.id === 'firmMentorForm') {
      e.preventDefault();
      const to = t.querySelector('#fnetTo')?.value;
      if (to) run('firmMentor', { op: 'ask', to }, 'Anfrage gesendet.');
    } else if (t.id === 'firmCouncilForm') {
      e.preventDefault();
      const template = t.querySelector('#fcrTpl')?.value, sector = t.querySelector('#fcrSec')?.value;
      const label = t.querySelector('#fcrTpl')?.selectedOptions?.[0]?.textContent ?? '';
      if (!(await ask({ title: 'Vorlage einbringen?', text: `${label} – nur einmal je Saison. Die Vorlage geht ohne Mitzeichner in die Erste Lesung.`, ok: 'Einbringen' }))) return;
      try {
        const r = await request('firmCouncilPropose', { template, sector });
        if (S.firmRanking) S.firmRanking = { ...S.firmRanking, council: r.firmNet };
        changed('firmRanking');
        import('./progress.js').then((m) => m.showProgress('firmen')).catch(() => {});
        toast('Vorlage eingebracht – sie kommt als Nächstes in die Erste Lesung.', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    }
  });
}
