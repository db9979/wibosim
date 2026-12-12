// Clan-Wappen am Server: strenge Prüfung (nur bekannte Kennungen aus public/js/art/emblem.js, nie freies SVG) und
// Standardwappen aus der Clan-ID für Clans, die noch keins gewählt haben – so sieht jeder Clan sofort eigen aus.
import { normEmblem, safeEmblem, defaultEmblem, emblemKey } from '../public/js/art/emblem.js';

export { normEmblem, defaultEmblem, emblemKey };

/** Wappen eines Clans: gespeichertes (geprüft) oder Standard aus der Clan-ID */
export function clanEmblem(c) {
  if (!c) return null;
  return safeEmblem(c.emblem) ?? defaultEmblem(c.id);
}

/**
 * Wappen setzen (Eingabe vom Client). null/'' setzt auf das Standardwappen zurück.
 * @returns {{emblem: object|null}} gespeicherter Wert (null = Standard)
 */
export function parseEmblemInput(raw) {
  if (raw === null || raw === undefined || raw === '' || raw === 'standard') return { emblem: null };
  let json = '';
  try { json = JSON.stringify(raw); } catch { throw new Error('Wappen: ungültige Angaben'); }
  if (json.length > 300) throw new Error('Wappen: zu viele Angaben');
  return { emblem: normEmblem(raw) };
}
