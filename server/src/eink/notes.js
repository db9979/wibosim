// Benachrichtigungen für den E-Ink-Infomonitor (Weg „Infomonitor“ in den Benachrichtigungs-Einstellungen, notifycore.js).
// Gesammelt wird je Spieler am Spieler selbst (p.einkNotes, höchstens NOTE_MAX Meldungen, keine älter als 24 h) und nur,
// solange ein Gerät gekoppelt ist. Das Gerät lässt sich nicht anstoßen: Meldungen erscheinen beim nächsten Abruf –
// auf der Seite „Benachrichtigungen“ (seit 0.133.1 kein Meldungsband mehr über den anderen Seiten).
//
// Quellen: social.notify (Posteingang/Hinweise, Weg eink) und Ad-hoc-Meldungen zu Werten im Depot bzw. der eigenen Firma (game.addNews).
// Erledigt-Logik: Was das Gerät angezeigt hat, gilt SHOWN_MS später als gezeigt und verschwindet aus dem Band. Eine
// Meldung, die im Spiel im Posteingang gelesen (oder gelöscht) wurde, erscheint ebenfalls nicht mehr im Band. Ab Firmware
// 1.3.0 lässt sich die Meldung im Band auch am Gerät erledigen („Weiter“ 3 s halten → POST /api/device/note/done, markDone):
// Sie verschwindet aus dem Band und gilt im Posteingang als gelesen.
import { cleanText, uid } from '../util.js';
import { route, einkCat, catOf, EINK_URGENT } from '../../public/js/notifycore.js';
import { prefsOf } from '../notifyprefs.js';

export const NOTE_MAX = 20;
export const NOTE_AGE = 24 * 3_600_000;
export const SHOWN_MS = 15 * 60_000;      // so lange bleibt eine angezeigte Meldung im Band
/** Ausgeführte Orders als Meldung aufs Gerät? Seit 0.150.2 aus: auf dem Infomonitor ohne Nutzen. */
export const FILL_NOTES = false;
export const FILL_MERGE_MS = 3 * 60_000;  // Teilausführungen derselben Order kurz hintereinander: eine Meldung

/** Hat der Spieler ein gekoppeltes Gerät? (Sammeln nur dann) */
export const notePaired = (g, pid) => !!g?.eink?.paired?.(pid);

const NF2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NF0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

function trim(p, now) {
  p.einkNotes = (p.einkNotes ?? []).filter((x) => x && now - x.ts < NOTE_AGE).slice(0, NOTE_MAX);
}

/** Bild des Spielers verwerfen, damit die Meldung beim nächsten Abruf (und in der Vorschau) sofort dabei ist */
const touch = (g, p) => { g.markDirty?.(p); try { g.eink?.invalidate?.(p.id); } catch { /* egal */ } };

/**
 * Meldung aufnehmen (Weg schon geprüft). cat: Kategorie (sonst aus kind), ref: ID der Posteingangs-Meldung.
 * @returns {object|null} der Eintrag
 */
export function addNote(g, p, { kind, cat, title, text = '', ref = null, extra = null }, now = Date.now()) {
  if (!p || p.rival) return null;
  const c = cat && catOf(cat) ? cat : einkCat(kind);
  if (!c) return null;
  const x = { id: uid(4), ts: now, cat: c, title: cleanText(title, 140), text: cleanText(text, 240), shown: null, ...(ref ? { ref } : {}), ...(EINK_URGENT.has(c) ? { urgent: true } : {}), ...(extra ?? {}) };
  (p.einkNotes ??= []).unshift(x);
  trim(p, now);
  touch(g, p);
  return x;
}

const wants = (p, cat) => route(prefsOf(p), cat).eink === true;

/** Live-Nachricht „fill“ (exchange.js) → Meldung „Kauf ausgeführt“; Teilausführungen kurz nacheinander zusammengefasst */
export function noteFill(g, pid, m, now = Date.now()) {
  if (!FILL_NOTES) return null;
  const p = g.players?.get(pid);
  if (!p || p.rival || !Number.isFinite(m?.qty) || !m.symbol || !notePaired(g, pid) || !wants(p, 'orders')) return null;
  const key = `fill:${m.account ?? 'main'}:${m.symbol}:${m.side}`;
  const list = p.einkNotes ?? [];
  const hit = list.find((x) => x.key === key && !x.shown && now - x.ts < FILL_MERGE_MS);
  const qty = (hit?.qty ?? 0) + m.qty;
  const val = (hit?.val ?? 0) + m.qty * (Number(m.price) || 0);
  const before = Number(m.before) || 0;
  const what = m.side === 'buy' ? (before < 0 ? 'Eindeckung' : 'Kauf') : before > 0 ? 'Verkauf' : 'Leerverkauf';
  const where = m.account === 'battle' ? ' · Battle-Depot' : m.account === 'fund' ? ' · Clan-Fonds' : '';
  const title = `${what} ausgeführt: ${NF0.format(qty)} × ${m.symbol}`;
  const text = `${hit ? 'im Schnitt ' : ''}zu ${NF2.format(qty ? val / qty : 0)} €${m.auction ? ' (Auktion)' : ''}${where}`;
  if (hit) {
    Object.assign(hit, { ts: now, qty, val, title, text });
    p.einkNotes = [hit, ...list.filter((x) => x !== hit)];
    touch(g, p);
    return hit;
  }
  return addNote(g, p, { cat: 'orders', title, text, extra: { key, qty, val } }, now);
}

/** Ad-hoc-Meldung (Spielwelt) → Spieler mit Gerät, die den Wert halten oder deren Firma es ist */
export function noteNews(g, n, now = Date.now()) {
  // auch Zahlungsschwierigkeiten und deren Ausgang (npcdistress.js): Die Aktie kann wertlos werden
  if (!n || n.real || !(/Ad-hoc/i.test(String(n.source ?? '')) || /^distress-/.test(String(n.id ?? '')))) return 0;
  const syms = new Set([n.symbol, ...(n.affected ?? [])].filter(Boolean));
  if (!syms.size) return 0;
  let k = 0;
  for (const pid of g.eink?.pairedPlayers?.() ?? []) {
    const p = g.players.get(pid);
    if (!p || p.rival || p.banned) continue;
    let own = null;
    try { own = g.firm?.firmOf?.(p.id)?.symbol ?? null; } catch { own = null; }
    const sym = [...syms].find((s) => s === own || (p.positions?.[s]?.qty ?? 0) !== 0);
    if (!sym || !wants(p, 'adhoc')) continue;
    addNote(g, p, { cat: 'adhoc', title: n.title, text: `${sym} · ${sym === own ? 'deine Firma' : 'in deinem Depot'}` }, now);
    k++;
  }
  return k;
}

/**
 * Stand für die Anzeige: live = alle Meldungen der letzten 24 h (neueste zuerst), open = noch nicht gezeigt und nicht
 * im Spiel gelesen (für das Band). Posteingangs-Meldungen, die es nicht mehr gibt, gelten als erledigt.
 */
export function noteState(p, now = Date.now()) {
  // alte Order-Meldungen (vor 0.150.2 gesammelt) nicht mehr zeigen
  const live = (p?.einkNotes ?? []).filter((x) => x && x.cat !== 'orders' && now - x.ts < NOTE_AGE && x.ts <= now + 60_000);
  let inbox = null;
  const done = (x) => {
    if (!x.ref) return false;
    inbox ??= new Map((p.inbox ?? []).map((i) => [i.id, i]));
    const i = inbox.get(x.ref);
    return !i || i.read || i.arch;
  };
  const open = live.filter((x) => !x.done && (!x.shown || now - x.shown < SHOWN_MS) && !done(x));
  return { live, open };
}

/** Wartet eine eilige Meldung (Order, Margin, Kursalarm) auf das Gerät? */
export const urgentWaiting = (p, now = Date.now()) => noteState(p, now).open.some((x) => x.urgent);

/**
 * Eilige Meldungen, die das Gerät noch nie gezeigt hat (offen, nicht erledigt, nicht im Spiel gelesen) – IDs, neueste zuerst.
 * Für „Eilige Meldungen einmal als eigene Seite zeigen“ (devices.js frame): Seite „Benachrichtigungen“ einmal statt der
 * nächsten Seite, auch wenn sie nicht eingeschaltet ist. Nicht eilige Meldungen erzwingen keine Seite.
 */
export const urgentUnshown = (p, now = Date.now()) => noteState(p, now).open.filter((x) => x.urgent && !x.shown).map((x) => x.id);

/** Das Gerät hat diese Meldungen angezeigt: ab jetzt läuft die Zeit bis „gezeigt“ */
export function markShown(g, p, ids, now = Date.now()) {
  if (!ids?.length || !p?.einkNotes) return 0;
  const set = new Set(ids);
  let n = 0;
  for (const x of p.einkNotes) if (set.has(x.id) && !x.shown) { x.shown = now; n++; }
  if (n) g.markDirty?.(p);
  return n;
}

/**
 * Meldung am Gerät erledigt (Firmware ab 1.3.0: „Weiter“ 3 s halten). id = Kennung aus der Kopfzeile X-Note; fehlt sie oder
 * ist sie unbekannt, gilt die Meldung im Band (die neueste offene). Die Meldung verschwindet aus dem Band; stammt sie aus dem
 * Posteingang, ist sie dort gelesen.
 * @returns {{ok: boolean, id: string|null, inbox: boolean}}
 */
export function markDone(g, p, id, now = Date.now()) {
  const list = p?.einkNotes ?? [];
  const want = typeof id === 'string' ? id.slice(0, 16) : '';
  // nur mit Kennung: ohne Meldungsband (seit 0.133.1) schickt das Gerät keine, und „Weiter“ halten soll nichts still erledigen
  const x = (want && list.find((n) => n && n.id === want)) || null;
  if (!x) return { ok: false, id: null, inbox: false };
  let inbox = false;
  if (!x.done) {
    x.done = now;
    if (x.ref) {
      const i = (p.inbox ?? []).find((m) => m.id === x.ref);
      if (i && !i.read) {
        try { g.social?.inboxAct?.(p, [x.ref], 'read'); inbox = true; } catch { i.read = true; inbox = true; }
      }
    }
    touch(g, p);
  }
  return { ok: true, id: x.id, inbox };
}
