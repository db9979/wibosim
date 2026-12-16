// Wetter über der Szene: Regen, Schnee, Nebel, Gewitter mit Blitz, Wind, Hitzeflimmern.
import { n, rect, path, g, op, lin, pattern, line } from '../svg.js';
import { fxHook } from './weatherfx.js';

export function rain(c, dense = 1) {
  const sl = c.wind * 3 + 2;
  const p = pattern(c, 14, 18, `<path d="M3 0l${n(-sl * 0.5)} 7M10 9l${n(-sl * 0.5)} 7" stroke="${c.P.rain}" stroke-width="0.7" stroke-linecap="round"/>`);
  return rect(0, 0, c.W, c.H, p, op(dense > 1 ? 0.45 : 0.38)) + (dense > 1 ? rect(0, 0, c.W, c.H, pattern(c, 9, 13, `<path d="M4 1l${n(-sl * 0.35)} 5" stroke="${c.P.rain}" stroke-width="0.4"/>`, { x: 3, y: 5 }), op(0.25)) : '');
}
export function snow(c) {
  const p1 = pattern(c, 22, 20, '<circle cx="4" cy="5" r="1.1" fill="#fff"/><circle cx="15" cy="14" r="0.8" fill="#fff"/><circle cx="11" cy="2" r="0.6" fill="#fff"/>');
  const p2 = pattern(c, 37, 31, '<circle cx="9" cy="12" r="1.7" fill="#fff"/><circle cx="28" cy="25" r="1.3" fill="#fff"/>', { x: 7, y: 3 });
  return rect(0, 0, c.W, c.H, p1, op(0.8)) + rect(0, 0, c.W, c.H, p2, op(0.75));
}
export function fog(c) {
  // Nebelbänke liegen am Horizont und lassen den Vordergrund klar: dichteste Schicht knapp über dem Horizont,
  // darunter rasch ausdünnend; dazu unregelmäßige Schwaden mit zufälliger Lage, damit Nebelbilder sich unterscheiden.
  const y0 = c.hz * 0.45, y1 = Math.min(c.H, c.hz + c.H * 0.28);
  const f = lin(c, [[0, c.P.fog, 0], [0.55, c.P.fog, 0.42], [0.72, c.P.fog, 0.22], [1, c.P.fog, 0]]);
  let s = rect(0, y0, c.W, y1 - y0, f);
  const k = c.r.int(3, 6);
  for (let i = 0; i < k; i++) {
    const w = c.W * c.r.range(0.25, 0.6), x = c.r.range(-0.2, 0.9) * c.W, y = c.hz + c.r.range(-0.1, 0.12) * c.H;
    s += `<ellipse cx="${n(x + w / 2)}" cy="${n(y)}" rx="${n(w / 2)}" ry="${n(c.H * c.r.range(0.02, 0.05))}" fill="${c.P.fog}"${op(c.r.range(0.2, 0.4))}/>`;
  }
  return s;
}
export function lightning(c, x, y0, y1) {
  fxHook(c, { t: 'bolt', x });
  let d = `M${n(x)} ${n(y0)}`, xx = x;
  const steps = 5;
  for (let i = 1; i <= steps; i++) { xx += c.r.range(-9, 9); d += `L${n(xx)} ${n(y0 + ((y1 - y0) * i) / steps)}`; }
  return path(d, 'none', ` stroke="#fff6c8" stroke-width="1.6" stroke-linejoin="bevel"`) + path(d, 'none', ` stroke="#fff6c8" stroke-width="5"${op(0.25)}`);
}
export function windLines(c, num) {
  let d = '';
  for (let i = 0; i < num; i++) { const x = c.r() * c.W, y = c.r() * c.H * 0.8, w = c.r.range(18, 40); d += `M${n(x)} ${n(y)}q${n(w / 2)} -3 ${n(w)} 0`; }
  return path(d, 'none', ` stroke="#ffffff" stroke-width="0.8" stroke-linecap="round"${op(0.5)}`);
}
/**
 * Niederschlag als Gruppe .wst: Läuft die Animationsebene mit fallendem Regen oder Schnee (fx/wxanim.js, Klasse
 * wfx-wx am Bild), blendet style.css die stehenden Striche aus; sonst bliebe gezeichneter Regen unter dem fallenden stehen
 */
const still = (s) => `<g class="wst">${s}</g>`;
/** Wetterschicht nach Tageszeit */
export function weatherLayer(c) {
  const wx = c.T.wx;
  if (wx === 'rain') return still(rain(c, 1));
  if (wx === 'storm') return still(rain(c, 2)) + (c.r.chance(0.7) ? lightning(c, c.r.range(0.15, 0.85) * c.W, 0, c.hz * c.r.range(0.7, 1)) : '') + rect(0, 0, c.W, c.H, '#101828', op(0.12));
  if (wx === 'snow') return still(snow(c));
  if (wx === 'fog') return fog(c);
  if (c.r.chance(0.12)) return windLines(c, 4);
  return '';
}
