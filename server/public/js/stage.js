// Team Bühne: Darstellung der erzählenden Texte – Debatte zu Gesetzesvorlagen, Regierungserklärung, Wahlkampfaussagen
// und Interviews der Rivalen. Texte vom Sprachmodell tragen by: 'ki' und ein kleines „KI“-Kürzel; Vorlagen nicht.
// Alles wird escaped – auch Modelltexte sind nur Daten.
import { S, changed } from './state.js';
import { request, on } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, ago, patch } from './util.js';
import { icon } from './icons.js';
import { avatar } from './avatar.js';
import { partyLogo } from './art/partylogo.js';
import { emptyArt } from './art.js';
import { pplPic } from './art/pplui.js';   // Porträts der Rednerinnen und Redner
import { rateHtml } from './textrate.js';   // Daumen an Reden und Erklärungen (nur Offline-Texte)

/** kleines Kürzel für Texte vom Sprachmodell */
export const kiTag = (by) => (by === 'ki' ? '<span class="stage-ki" title="Vom Sprachmodell formuliert – die Fakten stammen aus dem Spiel">KI</span>' : '');

/** Absätze aus einem (bereits gesäuberten) Text */
export const paras = (t) => String(t ?? '').split(/\n{2,}/).map((x) => `<p>${esc(x.trim())}</p>`).join('');

const partyOf = (id) => S.government?.parties?.find((p) => p.id === id || p.short === id);
const pmark = (id, size = 22) => { const p = partyOf(id); return p ? partyLogo({ id: p.id, short: p.short, color: /^#[0-9a-f]{3,8}$/i.test(p.color ?? '') ? p.color : '#888888' }, { size }) : ''; };

/** Redebeitrag mit Sprecher (Fraktion/Ministerium) */
export function speechHtml(sp, { side = '', cls = '' } = {}) {
  if (!sp?.text) return '';
  const lbl = side === 'pro' ? 'Dafür' : side === 'contra' ? 'Dagegen' : '';
  return `<figure class="stage-speech ${side ? `st-${side}` : ''} ${cls}">
    <figcaption>${pplPic(sp.name, { size: 40, role: 'politik', mood: side === 'pro' ? 'smile' : side === 'contra' ? 'serious' : 'neutral', cls: 'ppl-inl' })}${pmark(sp.party, 24)}<span class="stage-who"><b>${esc(sp.name)}</b><small>${esc(sp.role ?? '')}</small></span>${lbl ? `<span class="stage-side">${lbl}</span>` : ''}</figcaption>
    <blockquote>${paras(sp.text)}</blockquote>${kiTag(sp.by)}${rateHtml(sp)}</figure>`;
}

/** Debatte zu einer Vorlage: Rede und Gegenrede nebeneinander (mobil untereinander) */
export function debateHtml(d, { title = 'Debatte im Parlament' } = {}) {
  if (!d?.pro && !d?.contra) return '';
  return `<section class="stage-debate" aria-label="${esc(title)}"><h2 class="h4">${icon('megaphone', { size: 16 })} ${esc(title)}</h2>
    <div class="stage-debate-g">${speechHtml(d.pro, { side: 'pro' })}${speechHtml(d.contra, { side: 'contra' })}</div>${moreHtml(d.more)}</section>`;
}

/** weitere Fraktionen (bis zu zwei) – eingeklappt, damit die Karte kurz bleibt */
function moreHtml(more) {
  const list = (more ?? []).filter((x) => x?.text);
  if (!list.length) return '';
  return `<details class="pai-more"><summary>Weitere Fraktionen (${list.length})</summary><div class="stage-debate-g">${list.map((x) => speechHtml(x, { side: x.side })).join('')}</div></details>`;
}

/** Regierungserklärung (Karte „Regierung“) */
export function declarationHtml(decl, { open = true } = {}) {
  if (!decl?.text) return '';
  return `<details class="stage-decl"${open ? ' open' : ''}><summary>${icon('parliament', { size: 16 })} <b>Regierungserklärung</b></summary>${speechHtml(decl, { cls: 'flat' })}</details>`;
}

/** Wahlkampfaussagen der Spitzenkandidaten */
export function pledgesHtml(pledges) {
  const list = Object.values(pledges ?? {}).filter((x) => x?.text);
  if (!list.length) return '';
  return `<h3 class="h4">${icon('megaphone', { size: 16 })} Wahlkampf: Das sagen die Spitzenkandidaten</h3>
    <ul class="stage-pledges">${list.map((x) => `<li>${pplPic(x.name, { size: 44, role: 'politik', mood: 'smile' })}<div><p class="stage-pl-who">${pmark(x.party, 18)}<b>${esc(x.short ?? '')}</b> · ${esc(x.name)}</p><p class="stage-pl-t">„${esc(x.text)}“${kiTag(x.by)}${rateHtml(x)}</p></div></li>`).join('')}</ul>`;
}

// ================================================================ Rivalen-Interviews
const ivName = (name) => `<button type="button" class="plink" data-act="profile" data-name="${esc(name)}">${esc(name)}</button>`;

/** ein Interview (kompakt: Liste; sonst: ausführlich) */
export function interviewHtml(it, { compact = false } = {}) {
  const up = it.dir === 'gain';
  const badge = `<span class="stage-move ${up ? 'up' : 'down'}">${icon(up ? 'chart-up' : 'chart-down', { size: 14 })}${up ? '+' : '−'}${esc(String(it.pct).replace('.', ','))} %</span>`;
  if (compact) {
    return `<li class="stage-iv-row"><button type="button" class="stage-iv-open" data-act="stageInterview" data-id="${esc(it.id)}" aria-label="Interview mit ${esc(it.name)} lesen">
      ${avatar(it.name, { size: 36, badge: 'bot' })}<span class="stage-iv-txt"><b>${esc(it.name)}</b> ${badge}<small>${esc(it.outlet)} · ${ago(it.ts)}</small><span class="stage-iv-q">${esc(it.q)}</span></span></button></li>`;
  }
  return `<article class="stage-iv ${up ? 'gain' : 'loss'}">
    <header>${avatar(it.name, { size: 52, badge: 'bot' })}<div><p class="stage-iv-out">${icon('chat', { size: 14 })} ${esc(it.outlet)} · ${ago(it.ts)}</p>
      <h2>${ivName(it.name)} ${badge}</h2><small class="muted">${esc(it.title ?? '')} · computergesteuerter Rivale</small></div></header>
    <p class="stage-iv-qa"><span class="stage-iv-l">Frage</span>${esc(it.q)}</p>
    <div class="stage-iv-qa ans"><span class="stage-iv-l">${esc(it.name.split(' ')[0])}</span>${paras(it.a)}${kiTag(it.by)}</div>
    <p class="muted small">Ein Interview im Spiel – keine Anlageberatung.</p></article>`;
}

let ivModal = null;   // { el, close, id }
async function openInterview(id) {
  let it = (S.interviews ?? []).find((x) => x.id === id);
  // aus Posteingang oder Hinweis: die Liste ist nur auf der Community-Seite geladen – dann gezielt holen
  if (!it && id) {
    try { it = (await request('rivalInterviews', { id }, { feedback: false })).interviews?.[0]; } catch { /* unten */ }
    if (it) S.interviews = [...(S.interviews ?? []).filter((x) => x.id !== it.id), it].sort((a, b) => b.ts - a.ts);
  }
  if (!it) { toast('Dieses Interview ist nicht mehr verfügbar – es werden nur die letzten 30 aufbewahrt.', 'info'); return; }
  ivModal?.close();
  const m = openModal(`<div class="stage-iv-wrap">${interviewHtml(it)}</div>`, { cls: 'stage-iv-modal', label: `Interview mit ${it.name}`, onClose: () => { ivModal = null; } });
  ivModal = { ...m, id };
}

/** Karte „Interviews vom Parkett“ (Community) */
export function interviewsCardHtml() {
  const list = S.interviews ?? [];
  return `<div class="card stage-iv-card"><h2 class="card-h"><span>${icon('chat', { size: 18 })} Interviews vom Parkett</span></h2><div class="body">
    ${list.length ? `<ul class="stage-iv-list">${list.slice(0, 6).map((x) => interviewHtml(x, { compact: true })).join('')}</ul>`
      : emptyArt('chat', 'Noch keine Interviews. Nach großen Gewinnen oder Verlusten stehen die Rivalen den Wirtschaftsmedien Rede und Antwort.', { size: 'sm' })}
  </div></div>`;
}

/** Interviews eines Rivalen im Profil */
export function profileInterviewsHtml(list) {
  if (!list?.length) return '';
  for (const it of list) if (!(S.interviews ?? []).some((x) => x.id === it.id)) S.interviews = [...(S.interviews ?? []), it];
  return `<div class="stage-prof"><p class="muted small">${icon('chat', { size: 14 })} Zuletzt im Interview</p><ul class="stage-iv-list">${list.map((x) => interviewHtml(x, { compact: true })).join('')}</ul></div>`;
}

export async function loadInterviews() {
  try { S.interviews = (await request('rivalInterviews', {}, { feedback: false })).interviews ?? []; changed('interviews'); } catch { /* egal */ }
}

function onInterview(m) {
  const it = m.interview;
  if (!it?.id) return;
  S.interviews = [it, ...(S.interviews ?? []).filter((x) => x.id !== it.id)].sort((a, b) => b.ts - a.ts).slice(0, 30);
  changed('interviews');
  if (ivModal?.id === it.id) patch(ivModal.el.querySelector('.stage-iv-wrap'), interviewHtml(it));
  // Hinweis „Interview erschienen“ kommt je nach Einstellung als eigene Meldung vom Server (notifyprefs.js)
}

on('rivalInterview', onInterview);
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act="stageInterview"]');
  if (!a) return;
  e.preventDefault();
  a.closest('.toast')?.remove();
  openInterview(a.dataset.id);
});
