// Spielerfigur, Profilbanner und Vitrine am Server: strenge Prüfung gegen den Katalog (public/js/art/look.js, nur bekannte
// Kennungen) und gegen die Freischaltungen (Stufe aus progress.js, Erfolge aus achievements.js). Nie freies SVG.
// Gespeichert in p.look (Objekt mit Kennungen) und p.showcase (bis zu 6 Erfolgs-IDs). Wer nichts gewählt hat, behält sein
// bisheriges Bild (Initialen oder Profilbild) – alte Spielstände brauchen keine Umstellung.
import { normLook, lookLocked, safeLook, lookCode, lookFromSeed, needText, needMet, LOOK_SLOTS, SHOWCASE_MAX } from '../public/js/art/look.js';
import { levelOf } from './progress.js';
import { ACHIEVEMENTS } from './achievements.js';

/** Freischalt-Stand eines Spielers */
export const lookCtx = (p) => ({ level: levelOf(p?.xp ?? 0), ach: new Set(p?.achievements ?? []) });
const achTitle = (id) => ACHIEVEMENTS[id]?.title ?? id;

/** gültige Figur eines Spielers (gesperrte Teile ersetzt) oder null */
export function lookOf(p) {
  if (!p?.look || p.rival) return null;
  return safeLook(p.look, lookCtx(p));
}
/** gültige Vitrine (nur freigeschaltete Erfolge, ohne Doppelte) */
export function showcaseOf(p) {
  const has = new Set(p?.achievements ?? []);
  return [...new Set(Array.isArray(p?.showcase) ? p.showcase : [])].filter((id) => has.has(id) && ACHIEVEMENTS[id]).slice(0, SHOWCASE_MAX);
}
/** Code der Figur für die Leitung (leer = keine Figur) */
export const lookCodeOf = (p) => lookCode(lookOf(p));

/** Name → Code für alle Spieler mit Figur (Begrüßung) */
export function looksMap(g) {
  const out = {};
  for (const p of g.players.values()) { if (p.rival || p.banned || !p.look) continue; const c = lookCodeOf(p); if (c) out[p.name] = c; }
  return out;
}

/** Eigene Ansicht: Figur (oder Vorschlag), Katalog mit Freischaltungen, Vitrine */
export function lookView(p) {
  const ctx = lookCtx(p);
  const cur = lookOf(p);
  return {
    look: cur, suggest: cur ?? lookFromSeed(p.name), level: ctx.level, showcase: showcaseOf(p), max: SHOWCASE_MAX,
    // je Baustein die Teile mit Bedingung: frei oder nicht, und die Bedingung als Text
    needs: Object.fromEntries(LOOK_SLOTS.map(([k, , list]) => [k, list.filter((it) => it.need).map((it) => ({ id: it.id, ok: needMet(it.need, ctx), need: needText(it.need, achTitle) }))])),
  };
}

/**
 * Figur und Vitrine setzen (Eingabe vom Client). look: Objekt mit Kennungen, null = zurück zum bisherigen Bild.
 * show: Liste von Erfolgs-IDs. Wirft bei unbekannten Angaben oder gesperrten Teilen.
 */
export function setLook(g, p, { look, show } = {}) {
  if (!p || p.rival) throw new Error('Computergesteuerte Rivalen haben keine Figur');
  let changedLook = false;
  if (look !== undefined) {
    if (look === null || look === '') { changedLook = !!p.look; p.look = null; }
    else {
      let json = '';
      try { json = JSON.stringify(look); } catch { throw new Error('Figur: ungültige Angaben'); }
      if (json.length > 600 || typeof look !== 'object' || Array.isArray(look)) throw new Error('Figur: ungültige Angaben');
      for (const [k, v] of Object.entries(look)) {
        if (!LOOK_SLOTS.some(([s]) => s === k)) throw new Error(`Figur: unbekannter Baustein „${String(k).slice(0, 20)}“`);
        if (typeof v !== 'string' || normLook({ [k]: v })[k] !== v) throw new Error(`Figur: unbekannte Wahl für „${k}“`);
      }
      const n = normLook(look, p.look ?? lookFromSeed(p.name));
      const lock = lookLocked(n, lookCtx(p));
      if (lock.length) throw new Error(`${lock[0].label} ist noch nicht freigeschaltet (${needText(lock[0].need, achTitle)})`);
      changedLook = JSON.stringify(n) !== JSON.stringify(p.look ?? null);
      p.look = n;
    }
  }
  if (show !== undefined) {
    if (!Array.isArray(show) || show.length > SHOWCASE_MAX) throw new Error(`Vitrine: höchstens ${SHOWCASE_MAX} Erfolge`);
    const has = new Set(p.achievements ?? []);
    for (const id of show) if (typeof id !== 'string' || !has.has(id)) throw new Error('Vitrine: nur freigeschaltete Erfolge');
    p.showcase = [...new Set(show)];
  }
  g.markDirty(p);
  if (changedLook) { try { g.broadcast?.({ type: 'look', name: p.name, code: lookCodeOf(p) }); } catch { /* egal */ } }
  return lookView(p);
}
