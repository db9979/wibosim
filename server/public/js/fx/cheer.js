// Kurze Feier-Einblendung für echte Momente: Stufenaufstieg, neuer Erfolg, gewonnenes Battle, Turniersieg.
// Höchstens 2,5 s, blockiert nichts (nur die Karte nimmt Klicks an), nimmt den Fokus nicht weg, schließbar per
// Knopf oder Escape; mehrere Feiern kommen nacheinander. Bild: erzeugtes Abzeichen (art/badge.js), das sich beim Freischalten
// aufdreht, mit Lichtstreif über dem Metall und ab Gold einem Strahlenkranz in der Farbe der Seltenheit, dazu dezentes
// Konfetti aus celebrate.js. Bei „Animationen reduzieren“ erscheint nur das ruhende Abzeichen, ohne Konfetti.
import { esc } from '../util.js';
import { badgeSvg, achBadge, achTier, RARITY_LABEL } from '../art/badge.js';
import { burstFrom } from '../celebrate.js';
import { reducedMotion } from './motion.js';

export const CHEER_MS = 2500;   // gesamte Dauer einschließlich Ein- und Ausblenden
const OUT_MS = 220;
const queue = [];
let current = null;
let n = 0;
let host = null;

function hostEl() {
  if (host?.isConnected) return host;
  host = document.createElement('div');
  host.className = 'fx-cheer-host';
  host.setAttribute('role', 'status');
  host.setAttribute('aria-live', 'polite');
  host.setAttribute('aria-atomic', 'true');
  document.body.append(host);
  return host;
}

/**
 * Feier einreihen.
 * @param {{kicker: string, title: string, text?: string, art?: string, tone?: 'gold'|'calm'|'win', confetti?: boolean,
 *   action?: {label: string, run: Function}}} c art: SVG des Abzeichens
 */
export function cheer(c) {
  if (!c?.title) return;
  queue.push(c);
  if (queue.length > 6) queue.splice(0, queue.length - 6);   // nicht endlos nachholen
  if (!current) next();
}

/** aktuelle Feier schließen (z. B. für Tests) */
export const closeCheer = () => current?.close();

function next() {
  if (typeof document === 'undefined') return;
  if (document.hidden) { document.addEventListener('visibilitychange', next, { once: true }); return; }
  const c = queue.shift();
  if (!c) { current = null; return; }
  const h = hostEl();
  const el = document.createElement('div');
  const reduce = reducedMotion();
  // Seltenheit aus dem Abzeichen (data-tier): Farbe von Lichthof und Strahlen, ab Gold Strahlenkranz, immer ein Lichtstreif
  const tier = /data-tier="(\w+)"/.exec(c.art ?? '')?.[1] ?? '';
  el.className = `fx-cheer fx-cheer-${c.tone ?? 'gold'}${tier ? ` fx-tier-${tier}` : ''}${reduce ? ' fx-still' : ''}`;
  const fx = reduce ? '' : `<span class="fx-cheer-glow" aria-hidden="true"></span>${tier === 'gold' || tier === 'platinum' ? '<span class="fx-cheer-rays" aria-hidden="true"></span>' : ''}`;
  const shine = reduce || !c.art ? '' : '<span class="fx-cheer-shine" aria-hidden="true"></span>';
  el.innerHTML = `<div class="fx-cheer-pic">${fx}${c.art ?? ''}${shine}</div>
    <div class="fx-cheer-t"><small>${esc(c.kicker ?? '')}</small><b>${esc(c.title)}</b>${c.text ? `<span>${esc(c.text)}</span>` : ''}${c.action ? `<button type="button" class="linkish fx-cheer-go">${esc(c.action.label)}</button>` : ''}</div>
    <button type="button" class="fx-cheer-x" aria-label="Feier schließen" title="Schließen"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>`;
  h.append(el);
  let done = false, timer = 0, left = CHEER_MS - OUT_MS, startedAt = performance.now();
  const close = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    document.removeEventListener('keydown', onKey);
    el.classList.add('out');
    setTimeout(() => { el.remove(); next(); }, reduce ? 0 : OUT_MS);
  };
  const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal-bg')) close(); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', (e) => {
    if (e.target.closest('.fx-cheer-go')) { close(); c.action?.run(); return; }
    close();
  });
  // Darüberfahren oder Fokus auf der Karte hält die Zeit an (Zeitlimit anpassbar, WCAG 2.2.1)
  const pause = () => { if (!done && timer) { clearTimeout(timer); timer = 0; left -= performance.now() - startedAt; } };
  const resume = () => { if (!done && !timer) { startedAt = performance.now(); timer = setTimeout(close, Math.max(600, left)); } };
  el.addEventListener('pointerenter', pause);
  el.addEventListener('pointerleave', resume);
  el.addEventListener('focusin', pause);
  el.addEventListener('focusout', resume);
  timer = setTimeout(close, left);
  current = { el, close, c };
  n++;
  requestAnimationFrame(() => {
    el.classList.add('in');
    if (!reduce && c.confetti !== false) burstFrom(el.querySelector('.fx-cheer-pic'), 'confetti', { n: 34, spread: 0.7 });
  });
}

// ---------------------------------------------------------------- Feiern der einzelnen Anlässe
/** Erfolg freigeschaltet ({id, icon, title, desc}); sober: Lehrgeld-Erfolg ohne Konfetti */
export function cheerAchievement(a, { sober = false, text, action } = {}) {
  const rar = RARITY_LABEL[achTier(a.id)];
  cheer({ kicker: sober ? 'Erfolg – mit Lehrgeld' : `Erfolg freigeschaltet · ${rar}`, title: a.title, text: text ?? a.desc, tone: sober ? 'calm' : 'gold', confetti: !sober,
    art: achBadge({ ...a, unlocked: true }, { size: 76, uid: `c${n}`, cls: 'fx-cheer-art' }), action });
}
/** Stufenaufstieg: Abzeichen mit der Zahl der Stufe */
export function cheerLevel(level, { text, action, final = false } = {}) {
  cheer({ kicker: 'Stufenaufstieg', title: `Stufe ${level} erreicht`, text, tone: 'gold',
    art: badgeSvg(`stufe:${level}`, { size: 76, label: String(level), tier: final ? 'platinum' : level >= 8 ? 'gold' : level >= 4 ? 'silver' : 'bronze', uid: `c${n}`, cls: 'fx-cheer-art' }), action });
}
/** Battle gewonnen */
export function cheerBattle(score, { action, id = '' } = {}) {
  cheer({ kicker: 'Battle gewonnen', title: 'Du hast gewonnen!', text: score, tone: 'win',
    art: badgeSvg(`battle:${id}`, { size: 76, motif: 'swords', tier: 'silver', uid: `c${n}`, cls: 'fx-cheer-art' }), action });
}
/** Turniersieg */
export function cheerTournament(name, { text, action } = {}) {
  cheer({ kicker: 'Turniersieg', title: name || 'Turnier gewonnen', text, tone: 'gold',
    art: badgeSvg(`turnier:${name}`, { size: 76, motif: 'trophy', shape: 'lorbeer', tier: 'gold', uid: `c${n}`, cls: 'fx-cheer-art' }), action });
}
