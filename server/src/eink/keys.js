// Infomonitor: Tasten einmessen (ab Firmware 1.3.1, docs/INFOMONITOR.md › Tasten einmessen).
// Das Xteink X3 hat zwei Widerstandsleitern (Leiter 1 und 2) mit mehreren Seitentasten je Leitung. Eine Tastentabelle
// beschreibt je Taste die Leiter, das Zentrum in mV und die Wirkung; das Gerät ordnet einen Messwert der nächstgelegenen
// Taste derselben Leiter zu (Grenzen = Mitte zwischen benachbarten Zentren) und erkennt darüber „frei ab“ keine Taste.
//   - am Gerät eingemessen (POST /api/device/keycal) oder im Spiel von Hand gesetzt („Fern-Schwellen“ aus den Rohdaten)
//   - Zuordnung je Taste im Spiel wählbar: Weiter / Zurück / Neu laden / nichts
//   - ans Gerät mit jedem Bild in X-Config: „kt=rev,frei1,frei2,1N5,1P1110,…“ (rev = Stand, steigt bei jeder Änderung;
//     ohne Tasten = Standardgrenzen der Firmware), „kc=1“ = bitte einmessen
// Reine Funktionen (ohne Spielzustand), damit Gerät, Server und Tests dieselben Regeln nutzen.

/** Wirkung je Taste (Kürzel in X-Config) */
export const KEY_ACTS = Object.freeze({ N: 'Weiter', P: 'Zurück', R: 'Neu laden', X: 'nichts' });
/** höchstens so viele Seitentasten (X3: 4 an Leiter 1, 2 an Leiter 2) */
export const KEYCAL_MAX = 6;
/** Bitte ums Einmessen gilt so lange (das Gerät holt sie beim nächsten Abruf, z. B. nach dem Einschaltknopf) */
export const KEYCAL_REQ_MS = 24 * 3_600_000;
/** Messbereich des ADC (11 dB) in mV; Zentren derselben Leiter müssen so weit auseinander liegen */
export const KEY_MV_MAX = 3300, KEY_MIN_GAP = 100;
/** wie in der Firmware: oberste Standardstufe von Leiter 1 (WIBO_BTN1_BANDS) – „frei ab“ ohne Tasten liegt darüber */
export const DEFAULT_TOP_MV = 2270;

import { KEY_POS_ORDER } from './keylabels.js';

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/** nach Leiter, dann Zentrum sortieren (diese Reihenfolge gilt auch am Gerät: Nummer der Taste = Position) */
const sortKeys = (keys) => keys.slice().sort((a, b) => a.l - b.l || a.mv - b.mv);

/** Vorgabe-Zuordnung: je Leiter in Reihenfolge der Zentren abwechselnd Weiter, Zurück (wie die Standardgrenzen) */
export function defaultActs(keys) {
  const k = { 1: 0, 2: 0 };
  return sortKeys(keys).map((x) => (k[x.l]++ % 2 ? 'P' : 'N'));
}

/** „frei ab“ je Leiter wie die Firmware: Mitte zwischen oberstem Zentrum und Ruhewert, ohne Ruhewert oberstes + 250 mV; 0 = keine Tasten */
export function autoFree(keys, idle = []) {
  return [1, 2].map((l) => {
    const top = Math.max(-1, ...keys.filter((x) => x.l === l).map((x) => x.mv));
    if (top < 0) return 0;
    const i = Number(idle[l - 1]);
    return Number.isFinite(i) && i > top + 100 ? Math.floor((top + i) / 2) : Math.min(KEY_MV_MAX, top + 250);
  });
}

/**
 * Tastentabelle prüfen und vereinheitlichen.
 * @param {Array<{l:number, mv:number, raw?:number, act?:string}>} list
 * @param {{free?: number[], idle?: number[], acts?: boolean}} o free: „frei ab“ je Leiter (0/fehlt = automatisch)
 * @returns {{keys: Array<{l:number, mv:number, raw:number, act:string}>, free: number[]}}
 */
export function normTable(list, { free = null, idle = [] } = {}) {
  if (!Array.isArray(list)) throw new Error('Tastentabelle fehlt');
  if (list.length > KEYCAL_MAX) throw new Error(`Höchstens ${KEYCAL_MAX} Tasten`);
  const keys = list.map((x) => {
    const l = Number(x?.l), mv = Number(x?.mv), raw = x?.raw === undefined || x?.raw === null ? -1 : Number(x.raw);
    if (l !== 1 && l !== 2) throw new Error('Leiter muss 1 oder 2 sein');
    if (!isInt(mv, 0, KEY_MV_MAX)) throw new Error(`Zentrum in mV (0–${KEY_MV_MAX}, ganze Zahl)`);
    const act = x?.act === undefined ? null : String(x.act);
    if (act !== null && !KEY_ACTS[act]) throw new Error('Unbekannte Wirkung');
    // ab 1.6.0: Lage am Gehäuse (keylabels.js KEY_POS_ORDER), von der Einmessung gemeldet oder im Spiel gewählt
    const pos = x?.pos === undefined || x?.pos === null || x?.pos === '' ? null : String(x.pos);
    if (pos !== null && !KEY_POS_ORDER.includes(pos)) throw new Error('Unbekannte Lage');
    return { l, mv, raw: isInt(raw, -1, 4095) ? raw : -1, act, pos };
  });
  const ps = keys.map((k) => k.pos).filter(Boolean);
  if (new Set(ps).size !== ps.length) throw new Error('Zwei Tasten mit derselben Lage');
  const sorted = sortKeys(keys);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].l === sorted[i - 1].l && sorted[i].mv - sorted[i - 1].mv < KEY_MIN_GAP) throw new Error(`Zwei Tasten an Leiter ${sorted[i].l} liegen näher als ${KEY_MIN_GAP} mV beieinander`);
  }
  const def = defaultActs(sorted);
  const out = sorted.map((x, i) => ({ l: x.l, mv: x.mv, raw: x.raw, act: x.act ?? def[i], ...(x.pos ? { pos: x.pos } : {}) }));
  const auto = autoFree(out, idle);
  const f = [0, 1].map((i) => {
    const v = free?.[i] === undefined || free?.[i] === null || free?.[i] === '' ? 0 : Number(free[i]);
    if (!isInt(v, 0, KEY_MV_MAX)) throw new Error(`„Frei ab“ in mV (0–${KEY_MV_MAX}, ganze Zahl)`);
    if (!v) return auto[i];
    // oberstes Zentrum dieser Leiter; ohne Tasten gelten die Standardstufen der Firmware (Leiter 1 bis 2270, Leiter 2 ≈ 1660)
    const own = out.filter((x) => x.l === i + 1).map((x) => x.mv);
    const top = own.length ? Math.max(...own) : i === 0 ? DEFAULT_TOP_MV : 1660;
    if (v < top + 50) throw new Error(`„Frei ab“ für Leiter ${i + 1} muss mindestens ${top + 50} mV sein`);
    return v;
  });
  return { keys: out, free: f };
}

/** X-Config-Teil „kt=…“ (leer, solange der Server keine Tastentabelle kennt) */
export function keyTabHeader(tab) {
  if (!tab || !Number.isInteger(tab.rev)) return '';
  const keys = (tab.keys ?? []).map((k) => `${k.l}${KEY_ACTS[k.act] ? k.act : 'X'}${k.mv}`);
  return `kt=${[tab.rev, tab.free?.[0] ?? 0, tab.free?.[1] ?? 0, ...keys].join(',')}`;
}

/** nächster Stand (1 … 65535, dann wieder 1) */
export const nextRev = (tab) => ((tab?.rev ?? 0) % 65535) + 1;
