// Team Daten (Client): kurze Umfrage am Saisonende im Saisonrückblick – freiwillig, einmal je Saison. Der Server sagt,
// ob sie offen ist (zuletzt beendete Saison, mitgespielt, noch nicht teilgenommen); Antworten speichert er ohne Kontobezug.
import { request } from './net.js';
import { toast } from './ui.js';
import { esc, int } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { burstFrom } from './celebrate.js';
import { policyLink } from './privacy.js';

const closed = new Set();   // in dieser Sitzung weggeklickt (Saison)


function starHtml(q) {
  return `<fieldset class="dat-q dat-stars"><legend>${esc(q.text)}</legend>
    <div class="dat-star-row" role="radiogroup" aria-label="${esc(q.text)}">${[1, 2, 3, 4, 5].map((n) => `<label class="dat-star"><input type="radio" name="dat-rating" value="${n}"><span aria-hidden="true">${icon('star', { size: 26 })}</span><span class="sr">${n} von 5</span></label>`).join('')}</div>
    <small class="muted dat-star-lbl" id="datStarLbl">1 = gar nicht · 5 = sehr gut</small></fieldset>`;
}
function choiceHtml(q, max) {
  return `<fieldset class="dat-q"><legend>${esc(q.text)}</legend>
    <div class="dat-chips">${q.options.map((o, i) => `<label class="dat-chip"><input type="radio" name="dat-${q.id}" value="${esc(o)}" id="dat-${q.id}-${i}"><span>${esc(o)}</span></label>`).join('')}</div>
    <label class="sr" for="dat-${q.id}-t">Eigene Worte (optional)</label>
    <textarea id="dat-${q.id}-t" class="dat-free" rows="2" maxlength="${max}" placeholder="Eigene Worte (optional)"></textarea></fieldset>`;
}

function formHtml(v) {
  return `<div class="dat-sv-head">${art('ballot', { cls: 'dat-sv-art' })}<div><p class="sv-lbl">${icon('chat', { size: 16 })} Kurze Umfrage zu Saison ${int(v.season)}</p>
      <p class="muted small">Freiwillig, dauert eine Minute und hilft, das Spiel besser zu machen. Deine Antworten werden ohne Bezug zu deinem Konto gespeichert (${policyLink('mehr dazu')}).</p></div>
      <button type="button" class="icon-btn dat-sv-x" data-dsv="close" aria-label="Umfrage ausblenden">${icon('close', { size: 18 })}</button></div>
    <form class="dat-sv-form" novalidate>
      ${v.questions.map((q) => (q.kind === 'rating' ? starHtml(q) : choiceHtml(q, v.textMax))).join('')}
      <p class="err-line" role="alert"></p>
      <div class="dat-sv-actions"><button type="submit" class="btn">Antworten senden</button><button type="button" class="btn ghost" data-dsv="close">Nicht jetzt</button></div>
    </form>`;
}

const thanksHtml = (season) => `<div class="dat-sv-done">${art('check', { cls: 'dat-sv-art' })}<div><b>Danke für deine Antworten!</b><p class="muted small">Sie fließen anonym in die Auswertung zu Saison ${int(season)} ein.</p></div></div>`;

/**
 * Umfrage unter dem Rückblick einblenden (nach jedem Zeichnen aufrufen). Eigener Abschnitt NEBEN dem neu gezeichneten
 * Inhalt: ein nachgereichter Erzähltext zeichnet den Rückblick neu, die angefangene Umfrage bleibt dabei stehen.
 */
export async function mountSurvey(modalEl, r) {
  const wrap = modalEl?.querySelector('.sv-wrap');
  if (!wrap) return;
  let slot = modalEl.querySelector('#datSurvey');
  if (!r || r.live) { slot?.remove(); return; }
  const season = Number(r.season);
  if (slot && Number(slot.dataset.season) === season) return;   // schon da (Formular, Dank oder ausgeblendet)
  slot?.remove();
  slot = document.createElement('section');
  slot.className = 'dat-survey';
  slot.id = 'datSurvey';
  slot.dataset.season = String(season);
  slot.hidden = true;
  slot.setAttribute('aria-live', 'polite');
  wrap.after(slot);
  if (closed.has(season)) return;
  let v;
  try { v = (await request('surveyView', { season }, { feedback: false })).survey; } catch { slot.hidden = true; return; }
  if (!slot.isConnected || Number(slot.dataset.season) !== season) return;
  if (!v?.open) { slot.hidden = true; return; }
  slot.hidden = false;
  slot.innerHTML = formHtml(v);
  const form = slot.querySelector('form');
  form.addEventListener('change', (e) => {
    if (e.target.name === 'dat-rating') {
      const n = Number(e.target.value);
      slot.querySelectorAll('.dat-star').forEach((l, i) => l.classList.toggle('on', i < n));
      slot.querySelector('#datStarLbl').textContent = ['', 'Gar nicht', 'Eher nicht', 'Geht so', 'Gut', 'Sehr gut'][n];
    }
  });
  slot.addEventListener('click', (e) => {
    if (!e.target.closest('[data-dsv="close"]')) return;
    closed.add(season);
    slot.hidden = true;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = (n) => form.querySelector(`input[name="${n}"]:checked`)?.value ?? '';
    const body = {
      season, fun: val('dat-fun'), annoy: val('dat-annoy'), rating: Number(val('dat-rating')) || null,
      funText: form.querySelector('#dat-fun-t')?.value ?? '', annoyText: form.querySelector('#dat-annoy-t')?.value ?? '',
    };
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      await request('surveyAnswer', body);
      slot.dataset.state = 'done';
      slot.innerHTML = thanksHtml(season);
      burstFrom(slot.querySelector('.dat-sv-art'), 'sparks', { n: 14 });
    } catch (ex) { form.querySelector('.err-line').textContent = ex.message; btn.disabled = false; toast(ex.message, 'warn'); }
  });
}
