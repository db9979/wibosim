// Gebiet B – Beispieldaten für das Prüfwerkzeug (scripts/offtext-check.mjs) und die Tests: je Zweck eine Funktion
// beispiel(i) → Daten wie aus dem Spiel, deterministisch aus i (wechselnde Werte, Gruppen, Parteien, Titel).
import { rng, fnv } from '../../engine.js';
import { NPC_PARTIES, SECTORS, BILLS, MINISTRIES } from '../../../world.js';
import { GRUPPEN_IDS, GRUPPE_KURZ } from './figuren.js';

/** Würfel für Beispiel i: r() ∈ [0,1), int(a, b), one(liste), some(liste, n) */
export function dice(i, salt = '') {
  const r = rng(fnv(`bsp|${salt}|${i}`));
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const one = (a) => a[Math.floor(r() * a.length)];
  const some = (a, n) => { const c = [...a]; const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(r() * c.length), 1)[0]); return out; };
  return { r, int, one, some };
}
const nf = (x, d = 1) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

export const GRUENDE = ['Wirtschaftslage (Jobs, Preise, Wachstum)', 'Heizkosten (Gaspreis)', 'Gesetz: Mindestlohn', 'Gesetz: Mietpreisbremse', 'Zugeständnis: eine außerplanmäßige Rentenerhöhung',
  'Lobby-Skandal', 'Gesetz: Netzausbau auf dem Land', 'Boykott', 'Gesetz: CO2-Abgabe auf Heizöl', 'Streik in einer Spielerfirma'];

export function wochenFakten(i) {
  const d = dice(i, 'woche');
  return {
    gruppen: GRUPPEN_IDS.map((id) => {
      const st = d.int(18, 78), ch = d.int(-9, 9);
      const n = d.int(0, 2);
      return { id, name: GRUPPE_KURZ[id], stimmung: st, vorwoche: st - ch, veraenderung: ch, gruende: d.some(GRUENDE, n).map((g) => ({ grund: g, wirkung: d.one([-1, 1]) * d.int(3, 14) })) };
    }),
    inflation: `${nf(d.int(5, 60) / 10)} %`, arbeitslosigkeit: `${nf(d.int(35, 95) / 10)} %`, wachstum: `${nf(d.int(-20, 35) / 10)} %`,
    haushaltskrise: d.r() < 0.25, konsumklima: `${nf(d.int(880, 1120) / 10)} Punkten`, skala: 'Stimmung in Punkten von 0 bis 100, 50 = ausgeglichen',
  };
}
export const parteiBsp = (d) => d.one(NPC_PARTIES);
export const sektorBsp = (d) => d.one(Object.keys(SECTORS));
export const billBsp = (d) => d.one(BILLS);
export const ministeriumBsp = (d) => d.one(MINISTRIES).name;
export const TITEL = ['Mindestlohn auf 15 Euro', 'Sonderabgabe für Banken', 'Förderprogramm für die Digitalwirtschaft', 'Mietpreisbremse', 'Netzausbau auf dem Land', 'Grüne Investitionsoffensive für die Industrie',
  'Bürokratieentlastung für den Einzelhandel', 'Strengere Regulierung für die Pharmabranche', 'Klimaschutzauflagen für die Energiewirtschaft', 'Steuererleichterungen für Logistik und Transport', 'Pflegereform', 'Gaspreisbremse'];
