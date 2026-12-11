// Bewertung von Texten ohne Sprachmodell (Text-Werkstatt, offtext/werkstatt.js): kleiner, unaufdringlicher Daumen
// hoch/runter an Presse, Berichten und Coach-Notiz. Abschaltbar (Einstellung offRatePlayers → S.info.offRate);
// eine Stimme je Text, der Server begrenzt die Zahl der Bewertungen je Spieler.
import { S, loggedIn } from './state.js';
import { api } from './net.js';
import { toast } from './ui.js';
import { esc } from './util.js';
import { icon } from './icons.js';

const rated = new Set();   // in dieser Sitzung bewertete Texte

/** Daumen für einen Text (leer bei Modelltexten, ohne Anmeldung oder wenn abgeschaltet) */
export function rateHtml(text, by) {
  const t = String(text ?? '').trim().slice(0, 1500);
  if (t.length < 12 || by === 'ki' || !S.info?.offRate || !loggedIn()) return '';
  if (rated.has(t)) return ' <span class="trate muted small" role="status">Danke!</span>';
  const b = (gut, label) => `<button type="button" class="trate-b${gut ? '' : ' trate-down'}" data-act="offRate" data-gut="${gut ? 1 : 0}" aria-label="${label}" title="${label}">${icon('thumb', { size: 13 })}</button>`;
  return ` <span class="trate" data-rt="${esc(t)}">${b(true, 'Text gefällt mir')}${b(false, 'Text gefällt mir nicht')}</span>`;
}

export function initTextRate() {
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act="offRate"]');
    if (!btn) return;
    const box = btn.closest('.trate');
    const text = box?.dataset.rt;
    if (!text) return;
    for (const x of box.querySelectorAll('button')) x.disabled = true;
    try {
      await api('/api/texte/bewertung', { method: 'POST', body: { text, gut: btn.dataset.gut === '1' }, feedback: false });
      rated.add(text);
      box.textContent = 'Danke!';
      box.classList.add('muted', 'small');
    } catch (err) {
      toast(err.message, 'info');
      for (const x of box.querySelectorAll('button')) x.disabled = false;
    }
  });
}
