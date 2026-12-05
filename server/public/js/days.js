// Handelstag → Datum: Das Spiel zählt Handelstage fortlaufend („Tag 254“). Für Spieler zeigen wir stattdessen das Datum.
// Die Tabelle kommt mit der Begrüßung vom Server und wird beim Tageswechsel neu geholt. Im Turbo-Modus (viele
// Handelstage an einem Kalendertag) bleibt es bei „Tag N“.
import { S, sub, changed } from './state.js';
import { request, on } from './net.js';

let D = { dated: false, day: null, map: {} };
let loading = false;

function set(v) {
  if (!v || typeof v !== 'object') return;
  D = { dated: !!v.dated, day: v.day ?? null, map: v.map ?? {} };
  changed('days');
}
on('hello', (m) => set(m.dayDates));
/** Tabelle direkt setzen (Admin-Seite: kommt mit der Übersicht statt per WebSocket) */
export const setDayDates = (v) => set(v);
sub('market', () => {
  const day = S.market?.day;
  if (day === undefined || day === D.day || loading) return;
  loading = true;
  request('dayDates', {}, { feedback: false }).then((r) => set(r.days)).catch(() => {}).finally(() => { loading = false; });
});

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const p2 = (n) => String(n).padStart(2, '0');

/** Zeitpunkt eines Handelstags (ms) oder null (Turbo / unbekannt) */
export function dayTs(day) {
  if (!D.dated || !Number.isFinite(day)) return null;
  return D.map[day] ?? D.map[String(day)] ?? null;
}
/** Werden Handelstage als Datum gezeigt? */
export const datedDays = () => D.dated;

/**
 * Datum zu einem Handelstag, z. B. „04.12.26“ (year), „04.12.“ (year: false), mit wd: „Fr 04.12.26“.
 * Ohne Datum: „Tag 254“.
 */
export function dayLbl(day, { year = true, wd = false } = {}) {
  const ts = dayTs(day);
  if (!ts) return `Tag ${day}`;
  const d = new Date(ts);
  return `${wd ? `${WD[d.getDay()]} ` : ''}${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${year ? String(d.getFullYear()).slice(2) : ''}`;
}
/** Achsenbeschriftung: heute als „Heute“, sonst Datum */
export const dayAxis = (day) => (day === S.market?.day ? 'Heute' : dayLbl(day));
/** Hover-Text: Wochentag und Datum */
export const dayHover = (day) => `${dayLbl(day, { wd: true })}${day === S.market?.day ? ' (heute)' : ''}`;
