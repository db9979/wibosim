// Benachrichtigungs-Einstellungen je Spieler (Server-Seite). Die Prüfung selbst steht in public/js/notifycore.js
// (gleicher Code im Browser). Hier: Einstellungen am Spieler lesen und speichern, „Bezug zum Rivalen“ für Interviews,
// Hinweise an alle (Zeitung, Interviews) über den Posteingang verteilen und persönliche Live-Nachrichten
// (Erfolg, Battle, Kursalarm …) mit den erlaubten Wegen versehen, damit der Client nur noch anzeigt.
import { normPrefs, route, kindCat, einkCat, anyChannel, paperSub } from '../public/js/notifycore.js';
import { notePaired, noteFill } from './eink/notes.js';

export { kindCat, anyChannel };

/** Hat der Spieler diese Zeitungsausgabe abonniert? (Hinweise und E-Mail; PAPER_KINDS in notifycore.js) */
export const paperSubOf = (p, kind) => paperSub(prefsOf(p), kind);

/** Live-Nachrichten an einzelne Spieler, die einen sichtbaren Hinweis auslösen → Kategorie */
export const SEND_CAT = {
  achievement: 'achievement', levelUp: 'achievement', quest: 'achievement', unlock: 'achievement',
  battleInvite: 'battle', battleDeclined: 'battle', battle: 'battle', battleEnd: 'battle',
  fund: 'clan', alert: 'alert',
};

const cache = new WeakMap();   // Spieler → [Rohwert, normalisiert] (spart das Normalisieren bei jeder Meldung)

/** normalisierte Einstellungen eines Spielers (ohne gespeicherte Werte: Vorgaben) */
export function prefsOf(p) {
  const raw = p?.notifyPrefs ?? null;
  const hit = p && cache.get(p);
  if (hit && hit[0] === raw) return hit[1];
  const n = normPrefs(raw);
  if (p) cache.set(p, [raw, n]);
  return n;
}

/** Einstellungen speichern (geprüft); liefert die normalisierte Fassung */
export function setPrefs(p, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Ungültige Benachrichtigungs-Einstellungen');
  p.notifyPrefs = normPrefs(raw);
  return p.notifyPrefs;
}

/**
 * Hat der Spieler einen Bezug zum Rivalen? Er folgt ihm, hatte ein Battle gegen ihn oder hält die Aktie,
 * um die es im Interview geht (größte Position des Rivalen).
 */
export function isRelated(g, p, rivalId, symbol = null) {
  if (!p || !rivalId) return false;
  if (p.id === rivalId) return true;
  if ((p.follows ?? []).includes(rivalId)) return true;
  if (symbol && (p.positions?.[symbol]?.qty ?? 0) !== 0) return true;
  for (const b of g.bat?.list ?? []) if ((b.a === p.id && b.b === rivalId) || (b.b === p.id && b.a === rivalId)) return true;
  return false;
}

/**
 * Wege für eine Meldung an einen Spieler. n.cat oder n.kind bestimmt die Kategorie; n.rel = {id, symbol} des Rivalen
 * (nur Interviews); n.paperKind = Art der Zeitungsausgabe (nicht abonniert → kein Weg). Rivalen (Bots) bekommen alles wie bisher in den Posteingang.
 */
export function routeFor(g, p, n) {
  const cat = n.cat ?? kindCat(n.kind) ?? einkCat(n.kind);   // einkCat: Pflichtmeldung mit eigener Infomonitor-Wahl
  if (p.rival) return route(null, null);
  const related = cat === 'interview' ? isRelated(g, p, n.rel?.id, n.rel?.symbol) : true;
  const r = route(prefsOf(p), cat, { now: g.clock?.now?.() ?? Date.now(), tz: g.cfg?.timezone, related, paper: n.paperKind ?? null });   // paperKind: Abo der Zeitungsausgabe
  if (r.eink && !notePaired(g, p.id)) r.eink = false;   // Infomonitor nur mit gekoppeltem Gerät
  return r;
}

/** Hinweis an alle (menschlichen) Spieler – jeder bekommt ihn nur auf den Wegen, die er gewählt hat */
export function noticeAll(g, n) {
  let sent = 0;
  for (const p of g.players.values()) {
    if (p.rival || p.banned) continue;
    if (g.social.notify(p.id, n)) sent++;
  }
  return sent;
}

/**
 * sendTo so umhüllen, dass persönliche Live-Hinweise die erlaubten Wege mitbringen ({..., ch}).
 * Andere Nachrichten gehen unverändert durch; ein Fehler in der Prüfung blockiert nie die Zustellung.
 */
export function wrapSendTo(g, send) {
  return (pid, m) => {
    if (m?.type === 'fill') { try { noteFill(g, pid, m); } catch (e) { console.warn('[infomonitor]', e.message); } }   // Orders → Infomonitor
    const cat = m && SEND_CAT[m.type];
    if (cat && !m.ch) {
      try {
        const p = g.players?.get(pid);
        if (p && !p.rival) m = { ...m, ch: routeFor(g, p, { cat }) };
      } catch { /* egal: ohne ch zeigt der Client wie bisher */ }
    }
    // Schwall (Eröffnungsauktion, Handelsschluss): still zustellen, die Sammelmeldung folgt (bundle.js)
    try { m = g.bundle?.live(pid, m) ?? m; } catch (e) { console.warn('[sammelmeldung]', e.message); }
    return send(pid, m);
  };
}
