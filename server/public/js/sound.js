// Bestätigungston bei ausgeführter Order: leiser, kurzer Zweiklang per WebAudio (keine Audiodatei).
// Standardmäßig aus; Einstellung im Profil, gespeichert in localStorage (wibo.sound).
import { store } from './util.js';

let ctx = null;
let last = 0;

export const soundOn = () => store.get('sound', false) === true;
export const setSound = (on) => store.set('sound', !!on);

/** Kontext beim ersten Einschalten (Nutzergeste) anlegen – Safari spielt sonst nichts ab */
export function unlockSound() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx ??= new AC();
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  } catch { return false; }
}

/** @param {{force?: boolean}} [o] force: auch wenn abgeschaltet (Vorschau in den Einstellungen) */
export function playConfirm(o = {}) {
  if (!o.force && !soundOn()) return;
  const t = Date.now();
  if (t - last < 400) return;          // mehrere Teilausführungen → ein Ton
  last = t;
  if (!unlockSound() || !ctx) return;
  try {
    const now = ctx.currentTime;
    for (const [i, f] of [[0, 880], [1, 1318.5]]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      const s = now + i * 0.09;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.06, s + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(s);
      osc.stop(s + 0.18);
    }
  } catch { /* kein Ton möglich */ }
}
