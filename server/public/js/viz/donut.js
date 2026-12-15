// Ring (Donut): Winkel aus Anteilen (reine Rechnung), Kleinstes zu „Weitere“ bündeln und das SVG mit Lücken zwischen
// den Segmenten und der Summe in der Mitte.

/**
 * Segmentwinkel in Grad, beginnend oben (0°) im Uhrzeigersinn. Summe der Spannen = 360 (bei Summe > 0).
 * @param {number[]} values @returns {{a0: number, a1: number, f: number}[]}
 */
export function donutAngles(values) {
  const v = values.map((x) => Math.max(0, Number(x) || 0));
  const tot = v.reduce((a, b) => a + b, 0);
  let a = 0;
  return v.map((x, i) => {
    const f = tot ? x / tot : 0;
    const a0 = a;
    a = i === v.length - 1 && tot ? 360 : a + f * 360;
    return { a0, a1: a, f };
  });
}

/**
 * Segmente auf höchstens max begrenzen: die größten bleiben (feste Einträge wie Bargeld immer), der Rest wird „Weitere“.
 * @param {{k: string, v: number}[]} segs @param {number} max @param {{keep?: string[], label?: string}} [o]
 */
export function foldSegments(segs, max, { keep = [], label = 'Weitere' } = {}) {
  const pos = segs.filter((s) => s.v > 0);
  if (pos.length <= max) return pos;
  const fixed = pos.filter((s) => keep.includes(s.k));
  const rest = pos.filter((s) => !keep.includes(s.k)).sort((a, b) => b.v - a.v);
  const n = Math.max(1, max - fixed.length - 1);
  const top = rest.slice(0, n), tail = rest.slice(n);
  const other = { k: '_more', label, v: tail.reduce((a, s) => a + s.v, 0), n: tail.length };
  return [...top, ...(other.v > 0 ? [other] : []), ...fixed];
}

const f = (x) => (Math.round(x * 1000) / 1000).toString();
const pt = (cx, cy, r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };

/** Pfad eines Ringsegments (Grad, 0 = oben) */
export function arcPath(cx, cy, r0, r1, a0, a1) {
  if (a1 - a0 >= 359.999) a1 = a0 + 359.999;
  const large = a1 - a0 > 180 ? 1 : 0;
  const [x0, y0] = pt(cx, cy, r1, a0), [x1, y1] = pt(cx, cy, r1, a1), [x2, y2] = pt(cx, cy, r0, a1), [x3, y3] = pt(cx, cy, r0, a0);
  return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
}

const escA = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * @param {{k: string, label: string, v: number, color: string, cls?: string}[]} segs color: Farbwert oder var(--…)
 * @param {{value: string, sub?: string, aria?: string, gap?: number}} o value/sub: Text in der Mitte
 */
export function donutSvg(segs, { value = '', sub = '', aria = '', gap = 1.6 } = {}) {
  const S = 120, c = S / 2, r1 = 56, r0 = 40;
  const ang = donutAngles(segs.map((s) => s.v));
  const g = segs.filter((s) => s.v > 0).length > 1 ? gap : 0;
  const paths = segs.map((s, i) => {
    const { a0, a1, f: fr } = ang[i];
    if (!(fr > 0)) return '';
    const half = Math.min(g / 2, (a1 - a0) / 3);
    return `<path class="vz-seg${s.cls ? ` ${escA(s.cls)}` : ''}" d="${arcPath(c, c, r0, r1, a0 + half, a1 - half)}" style="fill:${escA(s.color)}" data-k="${escA(s.k)}"><title>${escA(s.label)}: ${Math.round(fr * 1000) / 10} %</title></path>`;
  }).join('');
  return `<svg class="vz-donut" viewBox="0 0 ${S} ${S}" role="img" aria-label="${escA(aria)}" focusable="false">
    <circle class="vz-donut-bg" cx="${c}" cy="${c}" r="${(r0 + r1) / 2}" stroke-width="${r1 - r0}"/>${paths}
    <text class="vz-donut-v" x="${c}" y="${c + 1}"${String(value).length > 9 ? ` font-size="${Math.max(9, 15 - (String(value).length - 9) * 1.2).toFixed(1)}"` : ''}>${escA(value)}</text>${sub ? `<text class="vz-donut-l" x="${c}" y="${c + 15}">${escA(sub)}</text>` : ''}
  </svg>`;
}
