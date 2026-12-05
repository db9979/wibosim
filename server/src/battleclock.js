// @ts-check
// Battle-Uhr: Aktien-Battles zählen nur die Zeit, in der für die erlaubten Werte gehandelt werden kann – Eröffnungs-
// auktion (Aufrufphase), fortlaufender Handel, Schlussauktion und, falls eingeschaltet, Abend- und Wochenendhandel
// beim Market Maker. Nachts und am Wochenende ohne Handel ruht die Uhr. Krypto-Battles laufen rund um die Uhr.
//
// Reine Funktionen über dem Börsenkalender (calendar.js): Sie springen von Abschnitt zu Abschnitt (Phasenende,
// Ende des Abendfensters, Eröffnung, Beginn des Wochenendhandels). Zeiten sind Zeiten der Spieluhr (g.clock); die
// Battles rechnen mit der Wanduhr – der Aufrufer rechnet um (im Betrieb identisch).
import { OPEN_CALL_MS } from './game/consts.js';
import { tzParts, zonedTs } from './calendar.js';

const MIN = 60_000;

/** Kann zum Zeitpunkt t (Spieluhr) laut Kalender gehandelt werden? @param {any} clock @param {number} t */
export function tradableAt(clock, t) {
  const st = clock.state(t);
  if (st.phase === 'continuous' || st.phase === 'closing') return true;
  if (st.phase === 'preopen') return clock.turbo || t >= st.openAt - OPEN_CALL_MS;   // Aufrufphase der Eröffnungsauktion
  return !!st.after;   // Abend-/Wochenendhandel (state() setzt after nur, wenn eingeschaltet)
}

/** Nächste mögliche Grenze nach t (Wechsel handelbar oder Pause), mindestens eine Sekunde später */
function nextEdge(clock, t) {
  const st = clock.state(t);
  const step = clock.turbo ? Math.max(1000, Math.round((Number(clock.cfg().dayMs) || 15 * MIN) / 60)) : 15 * MIN;
  let next;
  if (st.phase === 'continuous' || st.phase === 'closing') next = st.phaseEndsAt;
  else if (st.phase === 'preopen') next = !clock.turbo && t < st.openAt - OPEN_CALL_MS ? st.openAt - OPEN_CALL_MS : st.phaseEndsAt;
  else if (st.after) next = st.afterEndsAt ?? st.phaseEndsAt;
  else {
    // Nacht/Wochenende: bis zur Eröffnung (Aufrufphase) – oder, mit Wochenendhandel, bis zu dessen Beginn heute/morgen
    const cands = [st.phaseEndsAt, st.openAt - (clock.turbo ? 0 : OPEN_CALL_MS)];
    const c = clock.cfg();
    if (!clock.turbo && c.weekendTrading) {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(c.weekendStart ?? '10:00'));
      const p = tzParts(t, c.timezone);
      for (const plus of [0, 1]) {
        const d = new Date(Date.UTC(p.y, p.m - 1, p.d) + plus * 86_400_000);
        cands.push(zonedTs(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), m ? Number(m[1]) : 10, m ? Number(m[2]) : 0, c.timezone));
      }
    }
    next = Math.min(...cands.filter((x) => Number.isFinite(x) && x > t), t + (clock.turbo ? step : 36 * 60 * MIN));
  }
  return Math.max(t + 1000, Number.isFinite(next) ? next : t + step);
}

/**
 * Voraussichtliches Ende: ab `from` noch `remain` ms Battle-Zeit, gezählt nur, solange gehandelt werden kann.
 * @param {any} clock @param {number} from @param {number} remain @param {number} [maxSteps]
 */
export function projectEnd(clock, from, remain, maxSteps = 5000) {
  let t = from, left = Math.max(0, remain);
  if (left <= 0) return from;
  for (let i = 0; i < maxSteps; i++) {
    const edge = nextEdge(clock, t);
    if (tradableAt(clock, t)) {
      if (t + left <= edge) return t + left;
      left -= edge - t;
    }
    t = edge;
  }
  return t + left;   // Notbremse (kaputter Kalender): Rest einfach anhängen
}

/** Battle-Zeit (ms), die zwischen t0 und t1 gelaufen ist */
export function activeBetween(clock, t0, t1, maxSteps = 5000) {
  let t = t0, sum = 0;
  for (let i = 0; i < maxSteps && t < t1; i++) {
    const edge = Math.min(t1, nextEdge(clock, t));
    if (tradableAt(clock, t)) sum += edge - t;
    t = edge;
  }
  if (t < t1) sum += t1 - t;
  return sum;
}

/** Ab wann wieder gehandelt werden kann (t selbst, wenn jetzt schon) */
export function resumeAt(clock, t, maxSteps = 2000) {
  let x = t;
  for (let i = 0; i < maxSteps; i++) {
    if (tradableAt(clock, x)) return x;
    x = nextEdge(clock, x);
  }
  return null;
}
