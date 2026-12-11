// Bewertung von Texten ohne Sprachmodell (Text-Werkstatt, offtext/werkstatt.js): kleiner, unaufdringlicher Daumen
// hoch/runter an Zeitung, Firmenmitteilungen, Coach (Notiz, Marktbericht, Antworten, Hilfe-Chat), Wochenbrief,
// Handelsjournal, Stimmungsbericht und Politik. Erscheint nur an Offline-Texten: Der Server gibt ihnen eine Kennung mit
// (offId: {feld: Kennung}, server/actions.js OFF_MARK); ohne Kennung, ohne Anmeldung oder wenn abgeschaltet (Einstellung
// offRatePlayers → S.info.offRate) bleibt alles leer. Eine Stimme je Text, der Server begrenzt die Zahl je Spieler.
import { S, loggedIn } from './state.js';
import { api } from './net.js';
import { toast } from './ui.js';
import { esc } from './util.js';
import { icon } from './icons.js';

const rated = new Set();   // in dieser Sitzung bewertete Texte (Kennungen)

/**
 * Daumen für einen Text. obj: Objekt aus der Antwort des Servers (mit offId), feld: welches Textfeld (text, paras,
 * markt), text: angezeigter Text (Standard: obj[feld]). Leer, wenn der Server keine Kennung mitgab.
 */
export function rateHtml(obj, feld = 'text', text = null) {
  const id = obj?.offId?.[feld];
  if (!id || (obj.by === 'ki' && feld !== 'markt') || !S.info?.offRate || !loggedIn()) return '';
  const raw = text ?? (Array.isArray(obj[feld]) ? obj[feld].join(' ') : obj[feld]);
  const t = String(raw ?? '').trim().slice(0, 1500);
  if (rated.has(id)) return ' <span class="trate muted small" role="status">Danke!</span>';
  const b = (gut, label) => `<button type="button" class="trate-b${gut ? '' : ' trate-down'}" data-act="offRate" data-gut="${gut ? 1 : 0}" aria-label="${label}" title="${label}">${icon('thumb', { size: 13 })}</button>`;
  return ` <span class="trate" data-rid="${esc(id)}" data-rt="${esc(t)}">${b(true, 'Text gefällt mir')}${b(false, 'Text gefällt mir nicht')}</span>`;
}

export function initTextRate() {
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act="offRate"]');
    if (!btn) return;
    const box = btn.closest('.trate');
    const id = box?.dataset.rid;
    if (!id) return;
    for (const x of box.querySelectorAll('button')) x.disabled = true;
    try {
      await api('/api/texte/bewertung', { method: 'POST', body: { id, text: box.dataset.rt ?? '', gut: btn.dataset.gut === '1' }, feedback: false });
      rated.add(id);
      box.textContent = 'Danke!';
      box.classList.add('muted', 'small');
    } catch (err) {
      // auf einem anderen Gerät oder in einer früheren Sitzung schon bewertet: Daumen ausblenden statt erneut anbieten
      if (/schon bewertet/i.test(err.message ?? '')) {
        rated.add(id);
        box.textContent = 'Schon bewertet';
        box.classList.add('muted', 'small');
        return;
      }
      toast(err.message, 'info');
      for (const x of box.querySelectorAll('button')) x.disabled = false;
    }
  });
}
