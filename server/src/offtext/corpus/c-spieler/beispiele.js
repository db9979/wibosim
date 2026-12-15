// Gebiet C – Beispieldaten für das Prüfwerkzeug (scripts/offtext-check.mjs) und die Tests: je Zweck beispiel(i) →
// Daten wie aus dem Spiel, deterministisch aus i (wechselnde Firmen, Spieler, Zahlen). Nur fiktive Namen.
import { rng, fnv } from '../../engine.js';
import { COMPANIES, SECTORS } from '../../../world.js';
import { VORNAMEN_W, VORNAMEN_M, NACHNAMEN, STAEDTE } from '../gemeinsam/index.js';

/** Würfel für Beispiel i: r() ∈ [0,1), int(a, b), num(a, b, d), one(liste), some(liste, n) */
export function dice(i, salt = '') {
  const r = rng(fnv(`bspC|${salt}|${i}`));
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const num = (a, b, d = 1) => Math.round((a + r() * (b - a)) * 10 ** d) / 10 ** d;
  const one = (a) => a[Math.floor(r() * a.length)];
  const some = (a, n) => { const c = [...a]; const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(r() * c.length), 1)[0]); return out; };
  return { r, int, num, one, some };
}

export const FIRMEN = COMPANIES.map((c) => ({ name: c.name, symbol: c.symbol, sector: c.sector, branche: SECTORS[c.sector]?.name ?? c.sector }));
export const BRANCHEN = Object.entries(SECTORS).map(([k, v]) => ({ key: k, name: v.name }));

/** Spielernamen: Vorname Nachname, Kürzel oder Spitzname (wie Spieler sich nennen) */
const SPITZ = ['Kursfuchs', 'Orderbuchheld', 'Dividendenjäger', 'Börsenmöwe', 'Parketthai', 'Limitlotte', 'Spreadspecht', 'Trendreiter', 'Hafenbulle',
  'Nordbär', 'Zinsdrache', 'Tickerkatze', 'Wellenreiterin', 'Chartkapitän', 'Kurslotse', 'Depotdachs', 'Margenmeise', 'Glockenläufer', 'Auktionsfalke', 'Stoppuhr'];
export function spieler(d) {
  const x = d.r();
  if (x < 0.45) return `${d.one(d.r() < 0.5 ? VORNAMEN_W : VORNAMEN_M)} ${d.one(NACHNAMEN)}`;
  if (x < 0.75) return `${d.one(SPITZ)}${d.int(1, 99)}`;
  return `${d.one(d.r() < 0.5 ? VORNAMEN_W : VORNAMEN_M)}${d.one(['_', '', '.'])}${d.one(NACHNAMEN).slice(0, 4)}`;
}
export const CLANS = [['Hafenbullen', 'HAF'], ['Nordlicht Kapital', 'NLK'], ['Die Orderbuchbande', 'OBB'], ['Kursgold', 'KGO'], ['Glockenturm', 'GLT'], ['Möwenrunde', 'MÖW'],
  ['Zinswerk', 'ZIW'], ['Parkettfüchse', 'PFX'], ['Talheimer Börsenkreis', 'TBK'], ['Spreadsegler', 'SPS'], ['Silberau Invest', 'SAI'], ['Die Schlussglocken', 'SGL']];
export const TURNIERE = ['Herbstpokal', 'Wiborg-Cup', 'Hafenmeisterschaft', 'Glockenturnier', 'Nordhafen-Open', 'Frühjahrsklassiker', 'Talheimer Duell-Turnier', 'Winterpokal', 'Kurswechsel-Cup', 'Sommerturnier'];
export const MODI = ['Klassisch', 'Arena', 'Nur Kauf', 'Branchen-Duell', 'Krypto rund um die Uhr', 'Hebel-Duell'];
export const HAEUSER = ['Kontorbank Research', 'Hanseatische Analyse', 'Nordlicht Equity Research', 'Brückstedter Wertpapierhaus', 'Talheim Capital Research', 'Möwenhafen Securities Research', 'Wiborger Investmenthaus'];
export const orte = STAEDTE;

/** Zahl deutsch mit d Nachkommastellen */
export const nf = (x, d = 1) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const sp = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${nf(Math.abs(x), d)} %`;
export const eur = (x) => `${Math.round(Math.abs(x)).toLocaleString('de-DE')} €`;
export const seur = (x) => `${x >= 0 ? '+' : '−'}${Math.round(Math.abs(x)).toLocaleString('de-DE')} €`;
