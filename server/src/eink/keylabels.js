// Tastenschilder am Bildrand (ab Firmware 1.6.0, docs/INFOMONITOR.md „Tastenschilder“).
//
// Das Xteink X3 hochkant wie im Alltag (Bild 528 × 792 nach der Drehung cw): Einschaltknopf oben am Gehäuse rechts, je eine
// Seitentaste am linken und rechten Rand, vier Tasten unter dem Display (zwei Wippen mit je zwei Enden). Die Lagen stammen
// von einem Foto des Geräts (Anteil der Displayhöhe bzw. -breite) und gelten für die Vorgabe-Ausrichtung. Ist das Bild um
// 180° gedreht (rot ccw oder „Um 180° drehen“ anders als ab Werk), wandern die Schilder mit: links ↔ rechts, oben ↔ unten,
// Anteile gespiegelt. Gespiegelt (nur „Spiegeln“ anders) tauschen nur links und rechts. Querformat (rot none): keine Schilder.
//
// Die Einmessung ab 1.6.0 fragt die sechs Seitentasten in der Reihenfolge KEY_POS_ORDER ab und meldet je Taste die Lage
// (pos) mit; ältere Einmessungen bekommen die Lage im Spiel (Auswahl „Lage“ je Taste). Ohne bekannte Lage keine Randschilder.
//
// Schilder: schwarzes Kästchen direkt am Rand neben dem Knopf mit weißer Schrift (an den Seiten senkrecht), kleine Kerbe zum
// Knopf. Der Rand (2…24 px links und rechts, 2…21 oben, 771…790 unten; die äußersten Pixel verdeckt der Gehäuserahmen) ist frei vom Seiteninhalt (PX = 26); unten links
// weicht das Zustandsfeld (SLEEP_FIELD) einem Schild (bottomLeft).
import { textWidth } from './fontmetrics.js';

export const W = 528, H = 792;
/** Lage → Bereich am Rand (Anteile der Displayhöhe bzw. -breite, Vorgabe-Ausrichtung) und Text der Einmessung */
export const KEY_POS = Object.freeze({
  rl: Object.freeze({ side: 'left', from: 0.14, to: 0.30, label: 'Taste links am Rand' }),
  rr: Object.freeze({ side: 'right', from: 0.14, to: 0.30, label: 'Taste rechts am Rand' }),
  b1: Object.freeze({ side: 'bottom', at: 0.14, label: 'unten ganz links' }),
  b2: Object.freeze({ side: 'bottom', at: 0.41, label: 'unten zweite von links' }),
  b3: Object.freeze({ side: 'bottom', at: 0.57, label: 'unten dritte' }),
  b4: Object.freeze({ side: 'bottom', at: 0.86, label: 'unten ganz rechts' }),
  pw: Object.freeze({ side: 'top', at: 0.875, label: 'Einschaltknopf' }),
});
/** Reihenfolge der Einmessung (Firmware ab 1.6.0) */
export const KEY_POS_ORDER = Object.freeze(['rl', 'rr', 'b1', 'b2', 'b3', 'b4']);
/** Einstellung „Tastenschilder“ */
export const LABEL_MODES = Object.freeze({ aus: 'aus', aktionen: 'nur bei Aktionen', wach: 'auch nach dem Aufwecken' });
export const LABEL_DEFAULT = 'wach';
/** Kurztext je Wirkung für die Tastenhilfe nach dem Aufwecken */
const HELP = { N: 'Weiter', P: 'Zurück', R: 'Neu laden' };
const OPP = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };

/**
 * Lage einer Taste im Bild bei dieser Drehung: {side, a, b} (a…b Pixel entlang des Rands) oder null.
 * flip = um 180° gegenüber der Vorgabe, mirror = nur links/rechts getauscht.
 */
export function placeOf(pos, { flip = false, mirror = false } = {}) {
  const k = KEY_POS[pos];
  if (!k) return null;
  let side = k.side;
  const len = side === 'left' || side === 'right' ? H : W;
  let a = k.at !== undefined ? k.at - 0.04 : k.from, b = k.at !== undefined ? k.at + 0.04 : k.to;
  if (flip) { side = OPP[side]; [a, b] = [1 - b, 1 - a]; }
  if (mirror) {
    if (side === 'left' || side === 'right') side = OPP[side];
    else [a, b] = [1 - b, 1 - a];
  }
  return { side, a: Math.round(a * len), b: Math.round(b * len) };
}

/** Drehung des Bilds gegenüber der Vorgabe: rot (cw/ccw/none) und Ausrichtung im Spiel ({turn, mirror}, Vorgabe beide an) */
export function turnOf(rot, orient = {}, def = { turn: true, mirror: true }) {
  if (rot !== 'cw' && rot !== 'ccw') return null;
  const t = (orient.turn ?? def.turn) !== def.turn, m = (orient.mirror ?? def.mirror) !== def.mirror;
  return { flip: (rot === 'ccw') !== t, mirror: m };
}

/**
 * Schilder für ein Bild. tab = Tastentabelle (keys mit act und pos), slots = Aktionen der Seite ({n, p, e} je {label}) oder
 * null, help = Tastenhilfe nach dem Aufwecken. Ergebnis: [{side, a, b, t, s}] (t = Text, s = Zusatz klein) oder null.
 */
export function keyLabels(tab, { slots = null, help = false, turn = null, qr = false } = {}) {
  if (!turn) return null;
  const keys = (tab?.keys ?? []).filter((k) => KEY_POS[k.pos]);
  if (!keys.length) return null;
  const act = slots && Object.keys(slots).length ? slots : null;
  if (!act && !help) return null;
  const out = [];
  for (const k of keys) {
    let t = '', s = '';
    if (act) {
      if (k.act === 'N' && act.n) { t = act.n.label; s = '1 s'; }
      else if (k.act === 'P' && act.p) { t = act.p.label; s = act.e ? `1 s · 3 s: ${act.e.label}` : '1 s'; }
    } else t = HELP[k.act] ?? '';
    if (!t) continue;
    const pl = placeOf(k.pos, turn);
    // unten rechts liegt der QR-Code bis knapp über den Rand: dort kein Schild (Ruhezone des Codes)
    if (qr && pl.side === 'bottom' && pl.b > W * 0.7) continue;
    out.push({ ...pl, t, s });
  }
  if (help || act) {
    const pl = placeOf('pw', turn);
    if (!(qr && pl.side === 'bottom' && pl.b > W * 0.7)) out.push({ ...pl, t: 'Neu laden', s: '1 s' });
  }
  return out.length ? out : null;
}

/** Zeichnet die Schilder (SVG); Farben wie pages.js (K Schwarz, WH Weiß) */
export function labelsSvg(list, { K = '#000', WH = '#fff' } = {}) {
  if (!list?.length) return '';
  const o = [];
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // 17 px ohne Kantenglättung wie alle kleinen Texte (textstyle.js)
  const txt = (x, y, s, size, extra = '') => `<text x="${x}" y="${y}" font-family="Inter" font-size="${size}" font-weight="700" fill="${WH}" text-anchor="middle" text-rendering="optimizeSpeed"${extra}>${esc(s)}</text>`;
  for (const l of list) {
    const mid = (l.a + l.b) / 2;
    if (l.side === 'left' || l.side === 'right') {
      // senkrechtes Kästchen nah am Rand (Breite 18), Länge nach Text, mittig zum Knopf; Kerbe zeigt zum Rand (Knopf)
      const full = l.s ? `${l.t} · ${l.s}` : l.t;
      const fits = textWidth(full, 17, { weight: 700 }) + 20 <= Math.max(l.b - l.a, 150);
      const show = fits ? full : l.t;
      const len = Math.max(l.b - l.a, Math.ceil(textWidth(show, 17, { weight: 700 })) + 20);
      const y0 = Math.round(mid - len / 2), x0 = l.side === 'left' ? 2 : W - 24;
      o.push(`<rect x="${x0}" y="${y0}" width="22" height="${len}" rx="5" fill="${K}"/>`);
      o.push(`<g transform="translate(${x0 + 11} ${mid}) rotate(${l.side === 'left' ? -90 : 90})">${txt(0, 6, show, 17)}</g>`);
    } else {
      // waagerechtes Kästchen oben bzw. unten (Höhe 20), Breite nach Text
      const s = l.s && l.side === 'top' ? `${l.t} ${l.s}` : l.t;
      const w = Math.ceil(textWidth(s, 17, { weight: 700 })) + 14;
      const x0 = Math.max(2, Math.min(W - w - 2, Math.round(mid - w / 2)));
      const y0 = l.side === 'top' ? 1 : H - 21;
      o.push(`<rect x="${x0}" y="${y0}" width="${w}" height="20" rx="4" fill="${K}"/>`);
      o.push(txt(Math.round(x0 + w / 2), y0 + 15, s, 17));
    }
  }
  return o.join('');
}

/** liegt ein Schild unten im Bereich des Zustandsfelds (x < 240)? Dann zeichnet der Server dort kein Zustandsfeld */
export const bottomLeft = (list) => !!list?.some((l) => l.side === 'bottom' && l.a < 240);
