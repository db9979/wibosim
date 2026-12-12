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
/** Namensendungen je Branche: der Name verrät die Branche nicht falsch („Kiesel Pharma AG“ ist keine Bank) */
export const FB_SEKTOR = {
  tech: ['Technik', 'Systeme', 'Digital', 'Software'], energy: ['Energie', 'Solar', 'Kraftwerke'], auto: ['Mobil', 'Fahrzeugbau', 'Motoren'],
  banks: ['Bank', 'Kapital', 'Finanz'], pharma: ['Pharma', 'Arznei', 'Biotech'], consumer: ['Handel', 'Markenwaren', 'Kontor'],
  industry: ['Werke', 'Maschinenbau', 'Anlagenbau'], defense: ['Wehrtechnik', 'Sicherheitstechnik'], realestate: ['Bau', 'Immobilien', 'Wohnbau'],
  utilities: ['Versorgung', 'Stadtwerke', 'Wasserwerke'], telecom: ['Netze', 'Funk', 'Kommunikation'], logistics: ['Logistik', 'Spedition', 'Fracht'],
  media: ['Medien', 'Verlag', 'Studios'], materials: ['Chemie', 'Stahl', 'Rohstoffe'], health: ['Gesundheit', 'Kliniken', 'Medizintechnik'],
};
/** Endungen ohne Branchenbezug, wenn das Beispiel keine Branche nennt */
const FB_NEUTRAL = ['Werke', 'Kontor', 'Gruppe', 'Holding'];
/** Firmenname einer Spielerfirma: „Kiesel Technik AG“ – mit sektor passend zur Branche */
export const firmName = (d, sektor = null) => `${d.one(FA)} ${d.one(FB_SEKTOR[sektor] ?? FB_NEUTRAL)} ${d.one(['AG', 'AG', 'SE'])}`;
/** Firma und Branche zusammen gewürfelt: {firma, branche} */
export const firmaMitBranche = (d) => { const branche = d.one(SEKTOREN); return { firma: firmName(d, branche), branche }; };
/** Personenname */
export const personName = (d, w = d.r() < 0.5) => `${d.one(w ? VORNAMEN_W : VORNAMEN_M)} ${d.one(NACHNAMEN)}`;
/** Spielername (Mitspieler schreiben sich gern anders) */
export const spielerName = (d) => d.one([`${d.one(VORNAMEN_W)}${d.int(1, 99)}`, `${d.one(NACHNAMEN)}`, `${d.one(VORNAMEN_M)} ${d.one(NACHNAMEN)}`, `Händler${d.one(NACHNAMEN)}`, `${d.one(VORNAMEN_W)} ${d.one(NACHNAMEN).charAt(0)}.`]);
/** Betrag in Mio. € wie im Spiel („1,2 Mio. €“) */
export const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : Math.abs(x) < 1e5 ? 2 : 1 }).replace(/^-/, '−')} Mio. €`;
/** Vorquartal zu „Q1/4“ → „Q4/3“ */
export const vorQuartal = (q) => { const m = /^Q(\d)\/(\d+)$/.exec(String(q)); if (!m) return null; const n = Number(m[1]), y = Number(m[2]); return n > 1 ? `Q${n - 1}/${y}` : y > 1 ? `Q4/${y - 1}` : null; };
/** Betrag ohne „0 Mio. €“: kleine Werte werden auf mindestens 50.000 € gehoben, das Vorzeichen bleibt */
export const nichtNull = (x) => (Math.abs(x) < 50000 ? (x < 0 ? -50000 : 50000) : x);
export const sMio = (x) => `${x >= 0 ? '+' : '−'}${mio(Math.abs(x))}`;
export const quartal = (d) => `Q${d.int(1, 4)}/${d.int(1, 6)}`;
