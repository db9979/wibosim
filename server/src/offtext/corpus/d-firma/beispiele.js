// Gebiet D – Beispieldaten für Prüfwerkzeug und Tests: je Zweck beispiel(i) → Daten wie aus dem Spiel, deterministisch
// aus i. Firmennamen, Gründer und Mitspieler aus Bausteinen (alle erfunden).
import { rng, fnv } from '../../engine.js';
import { VORNAMEN_W, VORNAMEN_M, NACHNAMEN } from '../gemeinsam/namen.js';
import { BRANCHE } from './branchen.js';

/** Würfel für Beispiel i: r(), int(a, b), one(liste), some(liste, n) */
export function dice(i, salt = '') {
  const r = rng(fnv(`bspD|${salt}|${i}`));
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const one = (a) => a[Math.floor(r() * a.length)];
  const some = (a, n) => { const c = [...a]; const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(r() * c.length), 1)[0]); return out; };
  return { r, int, one, some };
}
export const SEKTOREN = Object.keys(BRANCHE);
const FA = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtbach', 'Gerstrand', 'Nordlicht', 'Falkenstein', 'Möwenkamp', 'Brückfeld', 'Haselgrund', 'Silberbach', 'Rabenhorst', 'Eichwerder', 'Kranichfeld', 'Ostmarsch'];
const FB = ['Werke', 'Technik', 'Systeme', 'Energie', 'Logistik', 'Pharma', 'Bau', 'Netze', 'Medien', 'Chemie', 'Gesundheit', 'Kontor', 'Mobil', 'Versorgung'];
/** Firmenname einer Spielerfirma: „Kiesel Technik AG“ */
export const firmName = (d) => `${d.one(FA)} ${d.one(FB)} ${d.one(['AG', 'AG', 'SE'])}`;
/** Personenname */
export const personName = (d, w = d.r() < 0.5) => `${d.one(w ? VORNAMEN_W : VORNAMEN_M)} ${d.one(NACHNAMEN)}`;
/** Spielername (Mitspieler schreiben sich gern anders) */
export const spielerName = (d) => d.one([`${d.one(VORNAMEN_W)}${d.int(1, 99)}`, `${d.one(NACHNAMEN)}`, `${d.one(VORNAMEN_M)} ${d.one(NACHNAMEN)}`, `Händler${d.one(NACHNAMEN)}`, `${d.one(VORNAMEN_W)} ${d.one(NACHNAMEN).charAt(0)}.`]);
/** Betrag in Mio. € wie im Spiel („1,2 Mio. €“) */
export const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : Math.abs(x) < 1e5 ? 2 : 1 })} Mio. €`;
export const sMio = (x) => `${x >= 0 ? '+' : '−'}${mio(Math.abs(x))}`;
export const quartal = (d) => `Q${d.int(1, 4)}/${d.int(1, 6)}`;
