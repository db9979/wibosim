// Stufe 3: Köpfe der kleinen Figuren in den Szenen (Passanten, Protest, Publikum, Händler). Eigenständig (nur Farbrechnung),
// damit kit.js und figur.js denselben Kopf zeichnen, ohne sich gegenseitig zu laden. Frisur, Haarfarbe und Hautton
// kommen deterministisch aus einem Schlüssel (Lage und Farben der Figur), ohne die Zufallsfolge der Szene zu verschieben.
// Von vorn: Gesicht mit Augen (ab etwa 3,5 px Kopfradius), Schatten auf der lichtabgewandten Seite, Ohr; von hinten:
// Hinterkopf mit Haar und Ohren; halb gedreht: Wange, Ohr und Nasenspitze auf einer Seite sichtbar.
import { mix, darken, lighten } from '../color.js';

const n = (v) => Math.round(v * 10) / 10;
const C = (x, y, r, f, x2 = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${f}"${x2}/>`;
const E = (x, y, rx, ry, f, x2 = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${f}"${x2}/>`;
const P = (d, f, x2 = '') => `<path d="${d}" fill="${f}"${x2}/>`;
/** Kuppel über dem Kopf von (x−w, y0) nach (x+w, y0) mit Scheitel bei top (kubisch, ohne Bogenbefehl) */
const dome = (x, w, y0, top) => { const c = (top - 0.25 * y0) / 0.75; return `M${n(x - w)} ${n(y0)}C${n(x - w)} ${n(c)} ${n(x + w)} ${n(c)} ${n(x + w)} ${n(y0)}`; };

/** Hauttöne der Szenenfiguren: von sehr hell bis sehr dunkel */
export const SKIN3 = ['#f6dcc6', '#f0c8a8', '#e7b896', '#e0b090', '#d29e78', '#c99470', '#b27c58', '#a8745a', '#8e5c40', '#7a5040', '#62402e', '#4e3224'];
/** Haarfarben (mit Grau und Weiß für Ältere) */
export const HAIR3 = ['#2a2018', '#3a2a20', '#1a1614', '#5a4030', '#8a6a48', '#a5532c', '#c8b090', '#d9bd86', '#6a6a6a', '#9a968f', '#d8d4cc', '#3a2a20'];

function hashKey(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const STYLES = [['kurz', 5], ['lang', 2.6], ['dutt', 1.2], ['zopf', 1.2], ['glatze', 1], ['locken', 1.6], ['schulter', 1.6], ['seite', 1.6]];
/** Frisur und Kennzahlen aus einem Schlüssel: { style, grey, k } */
export function headStyle(key) {
  const h = hashKey(String(key));
  let x = (h % 1000) / 1000 * STYLES.reduce((a, [, w]) => a + w, 0), style = 'kurz';
  for (const [id, w] of STYLES) { x -= w; if (x < 0) { style = id; break; } }
  return { style, grey: ((h >>> 10) % 100) < 14, k: h };
}

/**
 * Kopf mit Mittelpunkt (x, cy) und Radius rad (px). o: { skin, hair, style, back, turn (−1/1 halb gedreht), dir (Blick),
 * lit (Lichtseite −1/1), face (Gesicht zeichnen), shade (Schattenfarbe), ears: false (Ohren weglassen, sehr klein) }
 */
export function head3(x, cy, rad, o) {
  const skin = o.skin, hair = o.grey ? mix(o.hair, '#d8d4cc', 0.75) : o.hair, st = o.style ?? 'kurz', lit = o.lit ?? 1;
  const hs = darken(hair, 0.25), sh = o.shade ?? darken(skin, 0.28), r = rad, d = o.dir ?? 1;
  let b = '', s = '';
  // Haar hinter dem Kopf (lang, Schulter, Locken, Zopf)
  // von hinten fällt langes Haar über den Rücken (breiter, mit Strähnen), damit es nie wie ein verdecktes Gesicht wirkt
  if (st === 'lang' && o.back) b += P(`M${n(x - r * 1.08)} ${n(cy)}Q${n(x - r * 1.3)} ${n(cy + r * 2)} ${n(x - r * 1.12)} ${n(cy + r * 3)}Q${n(x)} ${n(cy + r * 3.25)} ${n(x + r * 1.12)} ${n(cy + r * 3)}Q${n(x + r * 1.3)} ${n(cy + r * 2)} ${n(x + r * 1.08)} ${n(cy)}Z`, hair) + (r > 6 ? P(`M${n(x - r * 0.45)} ${n(cy + r * 1.3)}q${n(-r * 0.1)} ${n(r * 1)} ${n(-r * 0.25)} ${n(r * 1.7)}M${n(x + r * 0.4)} ${n(cy + r * 1.3)}q${n(r * 0.12)} ${n(r * 1)} ${n(r * 0.28)} ${n(r * 1.75)}M${n(x)} ${n(cy + r * 1.4)}v${n(r * 1.7)}`, 'none', ` stroke="${darken(hair, 0.22)}" stroke-width="${n(Math.max(0.5, r * 0.09))}" stroke-linecap="round" opacity=".7"`) : '');
  else if (st === 'lang') b += P(`M${n(x - r * 1.08)} ${n(cy)}Q${n(x - r * 1.2)} ${n(cy + r * 1.9)} ${n(x - r * 0.9)} ${n(cy + r * 2.3)}H${n(x + r * 0.9)}Q${n(x + r * 1.2)} ${n(cy + r * 1.9)} ${n(x + r * 1.08)} ${n(cy)}Z`, o.back ? hair : hs);
  else if (st === 'schulter') b += P(`M${n(x - r * 1.08)} ${n(cy)}Q${n(x - r * 1.15)} ${n(cy + r * 1.2)} ${n(x - r * 0.95)} ${n(cy + r * 1.45)}H${n(x + r * 0.95)}Q${n(x + r * 1.15)} ${n(cy + r * 1.2)} ${n(x + r * 1.08)} ${n(cy)}Z`, o.back ? hair : hs);
  else if (st === 'locken') b += C(x, cy - r * (o.back ? 0.05 : 0.15), r * 1.24, o.back ? hair : hs);   // von hinten ein Lockenkopf in einer Farbe, kein dunkler Rahmen wie eine Kapuze
  if (st === 'zopf' && o.back) b += P(`M${n(x - r * 0.22)} ${n(cy + r * 0.4)}h${n(r * 0.44)}l${n(-r * 0.06)} ${n(r * 1.8)}h${n(-r * 0.32)}z`, hair);
  if (st === 'zopf' && !o.back) b += P(`M${n(x + d * r * 0.6)} ${n(cy - r * 0.6)}q${n(d * r * 0.9)} ${n(r * 0.3)} ${n(d * r * 0.7)} ${n(r * 1.6)}l${n(-d * r * 0.3)} 0q${n(d * r * 0.05)} ${n(-r * 0.9)} ${n(-d * r * 0.5)} ${n(-r * 1.2)}z`, hs);
  if (st === 'dutt' && !o.back) b += C(x - d * r * 0.25, cy - r * 0.95, r * 0.48, hs);
  // Ohren
  const ear = (sx) => o.ears === false ? '' : E(x + sx * r * 0.98, cy + r * 0.08, r * 0.2, r * 0.32, mix(skin, sh, 0.35));
  if (o.back) {
    s += ear(-1) + ear(1) + C(x, cy, r, skin);
    if (st === 'glatze') s += P(`${dome(x, r, cy + r * 0.1, cy + r * 1.04)}L${n(x + r * 0.9)} ${n(cy - r * 0.1)}Q${n(x)} ${n(cy + r * 0.45)} ${n(x - r * 0.9)} ${n(cy - r * 0.1)}Z`, mix(hair, skin, 0.3), ' opacity=".9"') + E(x - lit * r * 0.3, cy - r * 0.45, r * 0.32, r * 0.2, '#ffffff', ' opacity=".18"');
    else {
      // Haaransatz im Nacken tief (etwa Ohrläppchen): sonst wirkt die freie Haut wie ein Gesicht unter einem Pony
      const low = st === 'kurz' || st === 'seite' ? 0.98 : 1.05;
      s += P(`${dome(x, r * 1.03, cy + r * low * 0.6, cy - r * 1.06)}Q${n(x)} ${n(cy + r * (low > 1 ? 1.5 : low + 0.2))} ${n(x - r * 1.03)} ${n(cy + r * low * 0.6)}Z`, hair);
      if (st === 'dutt') s += C(x, cy - r * 0.3, r * 0.5, hs) + C(x - r * 0.1, cy - r * 0.38, r * 0.3, hair);
      if (st === 'locken') s += C(x - r * 0.5, cy - r * 0.55, r * 0.42, hair) + C(x + r * 0.5, cy - r * 0.55, r * 0.42, hair) + C(x, cy - r * 0.85, r * 0.45, hair);
      if (r > 4.5) s += P(`M${n(x - lit * r * 0.7)} ${n(cy - r * 0.55)}Q${n(x - lit * r * 0.2)} ${n(cy - r * 0.98)} ${n(x + lit * r * 0.3)} ${n(cy - r * 0.9)}`, 'none', ` stroke="${lighten(hair, 0.28)}" stroke-width="${n(Math.max(0.5, r * 0.16))}" stroke-linecap="round" opacity=".55"`);
    }
    if (o.turn && r > 3 && st !== 'lang' && st !== 'schulter') {   // langes Haar verdeckt die Wange
      // halb gedreht: Wange mit Ohr und Nasenspitze auf der Seite turn
      const t = o.turn;
      s += P(`M${n(x + t * r * 0.35)} ${n(cy - r * 0.2)}Q${n(x + t * r * 1.05)} ${n(cy - r * 0.1)} ${n(x + t * r * 1.0)} ${n(cy + r * 0.55)}Q${n(x + t * r * 0.7)} ${n(cy + r * 0.95)} ${n(x + t * r * 0.3)} ${n(cy + r * 0.8)}Z`, skin)
        + P(`M${n(x + t * r * 0.98)} ${n(cy + r * 0.05)}l${n(t * r * 0.2)} ${n(r * 0.22)}l${n(-t * r * 0.18)} ${n(r * 0.06)}z`, skin) + E(x + t * r * 0.55, cy + r * 0.1, r * 0.17, r * 0.28, mix(skin, sh, 0.4));
    }
    return b + s;
  }
  // von vorn
  s += ear(-1) + ear(1) + C(x + d * r * 0.06, cy, r, skin);
  // Schatten auf der Seite ohne Licht (Halbmond)
  if (o.face !== false && r > 2.2) s += P(`M${n(x)} ${n(cy - r)}A${n(r)} ${n(r)} 0 0 ${lit > 0 ? 0 : 1} ${n(x)} ${n(cy + r)}A${n(r * 0.6)} ${n(r)} 0 0 ${lit > 0 ? 1 : 0} ${n(x)} ${n(cy - r)}Z`, sh, ' opacity=".28"');
  // Haar vorn
  const cap = (lo, side = 0) => P(`${dome(x, r * 1.04, cy + r * lo, cy - r * 1.08)}Q${n(x + r * (0.55 + side * 0.3))} ${n(cy - r * 0.62)} ${n(x + side * r * 0.25)} ${n(cy - r * 0.5)}Q${n(x - r * (0.55 - side * 0.3))} ${n(cy - r * 0.62)} ${n(x - r * 1.04)} ${n(cy + r * lo)}Z`, hair);
  if (st === 'glatze') s += P(`M${n(x - r * 1.02)} ${n(cy + r * 0.25)}Q${n(x - r * 1.05)} ${n(cy - r * 0.35)} ${n(x - r * 0.75)} ${n(cy - r * 0.45)}L${n(x - r * 0.8)} ${n(cy + r * 0.1)}ZM${n(x + r * 1.02)} ${n(cy + r * 0.25)}Q${n(x + r * 1.05)} ${n(cy - r * 0.35)} ${n(x + r * 0.75)} ${n(cy - r * 0.45)}L${n(x + r * 0.8)} ${n(cy + r * 0.1)}Z`, hair) + E(x - lit * r * 0.3, cy - r * 0.55, r * 0.3, r * 0.18, '#ffffff', ' opacity=".22"');
  else if (st === 'seite') s += cap(0.15, d) + P(`M${n(x - d * r * 0.2)} ${n(cy - r * 0.95)}Q${n(x + d * r * 0.9)} ${n(cy - r * 0.85)} ${n(x + d * r * 1.04)} ${n(cy + r * 0.1)}L${n(x + d * r * 0.7)} ${n(cy - r * 0.35)}Z`, hair);
  else if (st === 'locken') s += cap(0.05) + C(x - r * 0.55, cy - r * 0.7, r * 0.42, hair) + C(x + r * 0.55, cy - r * 0.7, r * 0.42, hair) + C(x, cy - r * 0.95, r * 0.45, hair);
  else s += cap(st === 'lang' || st === 'schulter' ? 0.6 : 0.1);
  if (st === 'lang' || st === 'schulter') s += P(`M${n(x - r * 1.04)} ${n(cy)}L${n(x - r * 1.1)} ${n(cy + r * (st === 'lang' ? 1.9 : 1.3))}L${n(x - r * 0.78)} ${n(cy + r * (st === 'lang' ? 1.8 : 1.2))}L${n(x - r * 0.82)} ${n(cy)}ZM${n(x + r * 1.04)} ${n(cy)}L${n(x + r * 1.1)} ${n(cy + r * (st === 'lang' ? 1.9 : 1.3))}L${n(x + r * 0.78)} ${n(cy + r * (st === 'lang' ? 1.8 : 1.2))}L${n(x + r * 0.82)} ${n(cy)}Z`, hair);
  // Gesicht: Augen, Brauen, Mund (nur groß genug)
  if (o.face !== false && r >= 3.5) {
    const ink = mix(skin, '#120a06', 0.82), ex = r * 0.36, ey = cy + r * 0.08, fx = x + d * r * 0.12;
    s += E(fx - ex, ey, Math.max(0.45, r * 0.1), Math.max(0.55, r * 0.13), ink) + E(fx + ex, ey, Math.max(0.45, r * 0.1), Math.max(0.55, r * 0.13), ink);
    if (r >= 5.5) {
      const bc = darken(o.hair, 0.15), bw = Math.max(0.4, r * 0.07);
      s += P(`M${n(fx - ex - r * 0.16)} ${n(ey - r * 0.26)}h${n(r * 0.3)}M${n(fx + ex - r * 0.14)} ${n(ey - r * 0.26)}h${n(r * 0.3)}`, 'none', ` stroke="${bc}" stroke-width="${n(bw)}" stroke-linecap="round"`);
      s += P(`M${n(fx - r * 0.18)} ${n(cy + r * 0.55)}q${n(r * 0.18)} ${n(r * 0.1)} ${n(r * 0.36)} 0`, 'none', ` stroke="${mix(skin, '#6a2a2a', 0.45)}" stroke-width="${n(Math.max(0.4, r * 0.08))}" stroke-linecap="round"`);
      s += P(`M${n(fx + d * r * 0.05)} ${n(ey + r * 0.05)}l${n(d * r * 0.1)} ${n(r * 0.28)}l${n(-d * r * 0.12)} ${n(r * 0.04)}`, 'none', ` stroke="${sh}" stroke-width="${n(Math.max(0.35, r * 0.06))}" stroke-linecap="round" stroke-linejoin="round" opacity=".7"`);
    }
  }
  return b + s;
}
