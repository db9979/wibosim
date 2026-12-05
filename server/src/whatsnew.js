// Team Betrieb 2: „Was ist neu“ gebündelt – alle Neuerungen seit dem letzten Besuch eines Spielers in einem Dialog.
// Maßstab ist die zuletzt gesehene Version des Spielers (p.whatsNewSeen, über Geräte hinweg). Ältere Konten ohne diesen
// Wert nehmen die Version, die der Browser zuletzt gesehen hat (localStorage). Neue Spieler sehen bei der ersten
// Anmeldung nichts. Zeilen für die Spielleitung („Admin…“) bleiben weg.
import { VERSION, CHANGELOG } from './version.js';
import { cmpVer } from './updgate.js';

const VER_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const NEW_PLAYER_MS = 24 * 3_600_000;   // so lange gilt ein Konto ohne gesehene Version als neu
const MAX_ITEMS = 80;
export const TYPES = ['neu', 'besser', 'fix'];

/**
 * Neuerungen zwischen since (ausschließlich) und current (einschließlich), nach Art gruppiert, neueste zuerst.
 * @returns {{since: string, current: string, versions: {version: string, date: string, title: string}[], groups: Record<string, {text: string, version: string}[]>, total: number}}
 */
export function bundle(since, current = VERSION.version, changelog = CHANGELOG) {
  const entries = changelog.filter((e) => cmpVer(e.version, since) > 0 && cmpVer(e.version, current) <= 0);
  const groups = { neu: [], besser: [], fix: [] };
  let total = 0;
  for (const e of entries) {
    for (const i of e.items ?? []) {
      const text = String(i.text ?? '').trim();
      if (!text || /^Admin\b/i.test(text)) continue;
      const t = TYPES.includes(i.type) ? i.type : 'besser';
      if (total >= MAX_ITEMS) break;
      groups[t].push({ text, version: e.version });
      total++;
    }
  }
  return { since, current, versions: entries.map((e) => ({ version: e.version, date: e.date, title: e.title })), groups, total };
}

/**
 * Für einen Spieler: zeigen oder nicht, und die gesehene Version auf den aktuellen Stand setzen.
 * @param {any} p Spieler @param {string|null} local im Browser zuletzt gesehene Version @param {{now?: number, current?: string, changelog?: any[]}} [o]
 * @returns {{show: boolean, reason?: string, since?: string, current: string, versions?: any[], groups?: any, total?: number, changed: boolean}}
 */
export function whatsNewFor(p, local, { now = Date.now(), current = VERSION.version, changelog = CHANGELOG } = {}) {
  const seen = VER_RE.test(String(p.whatsNewSeen ?? '')) ? p.whatsNewSeen : null;
  const hint = VER_RE.test(String(local ?? '')) ? String(local) : null;
  const isNew = !seen && (!hint || now - (p.joined ?? 0) < NEW_PLAYER_MS);
  const since = seen ?? hint;
  const changed = p.whatsNewSeen !== current && (!seen || cmpVer(current, seen) > 0);
  if (changed) p.whatsNewSeen = current;
  if (isNew) return { show: false, reason: 'neu', current, changed };
  if (!since || cmpVer(current, since) <= 0) return { show: false, reason: 'gesehen', current, changed };
  const b = bundle(since, current, changelog);
  return { show: b.total > 0, ...b, changed };
}

/** Verdrahtung: POST /api/whatsnew {local} (angemeldet) */
export function mountWhatsNew({ app, auth, wrap, game }) {
  app.post('/api/whatsnew', auth, wrap((req) => {
    const r = whatsNewFor(req.player, req.body?.local ?? null);
    if (r.changed) game.markDirty(req.player);
    const { changed, ...out } = r;
    return out;
  }));
}
