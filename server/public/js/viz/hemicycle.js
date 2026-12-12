// Parlament als Halbrund: Sitzplätze (reine Rechnung), Reihenfolge Regierung → Opposition, Verteilung der Ja-/Nein-/
// Enthaltungs-Stimmen je Fraktion und das SVG dazu. Ohne DOM nutzbar (Tests); die Animation macht nur CSS.
// Jeder Sitz ist eine kleine Figur (Kopf mit Hautton aus art/people.js, Schultern in Fraktions- bzw. Stimmfarbe).
import { SKIN } from '../art/people.js';

/**
 * Sitzplätze im Halbrund: Mittelpunkt (0, 0), äußerer Radius 1, Sitze von links (180°) nach rechts (0°) sortiert.
 * Reihen innen haben weniger Plätze (proportional zum Radius).
 * @param {number} total @param {{rows?: number, inner?: number}} [o]
 * @returns {{seats: {x: number, y: number, a: number, row: number}[], r: number, rows: number}} r = Sitzradius
 */
export function hemiSeats(total, { rows, inner = 0.4 } = {}) {
  const n = Math.max(0, Math.floor(total));
  if (!n) return { seats: [], r: 0, rows: 0 };
  const R = rows ?? Math.max(1, Math.min(12, Math.round(Math.sqrt(n / 4.2))));
  const step = (1 - inner) / R;
  const radii = Array.from({ length: R }, (_, i) => inner + step * (i + 0.5));
  const sum = radii.reduce((a, x) => a + x, 0);
  // Plätze je Reihe nach Radius, Rest nach größtem Bruchteil
  const raw = radii.map((r) => (n * r) / sum);
  const cnt = raw.map(Math.floor);
  let left = n - cnt.reduce((a, x) => a + x, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || b[1] - a[1]).forEach(([, i]) => { if (left > 0) { cnt[i]++; left--; } });
  const seats = [];
  radii.forEach((r, row) => {
    const k = cnt[row];
    for (let j = 0; j < k; j++) {
      const a = k === 1 ? Math.PI / 2 : Math.PI - (Math.PI * j) / (k - 1);
      seats.push({ x: r * Math.cos(a), y: -r * Math.sin(a), a, row });
    }
  });
  seats.sort((p, q) => q.a - p.a || p.row - q.row);
  // Sitzgröße: kleiner als der halbe Abstand in der Reihe und zwischen den Reihen
  const minArc = Math.min(...radii.map((r, i) => (cnt[i] > 1 ? (Math.PI * r) / (cnt[i] - 1) : Infinity)));
  return { seats, r: Math.min(step, minArc) * 0.42, rows: R };
}

/**
 * Reihenfolge: Regierungsparteien links, dann die Opposition; innerhalb jeweils von staatsnah nach marktliberal.
 * @param {{id: string, seats: number, pos?: {markt?: number}}[]} parties @param {Set<string>|string[]} coalition
 */
export function hemiOrder(parties, coalition) {
  const gov = coalition instanceof Set ? coalition : new Set(coalition ?? []);
  return parties.filter((p) => p.seats > 0).sort((a, b) => (gov.has(b.id) - gov.has(a.id)) || ((a.pos?.markt ?? 0) - (b.pos?.markt ?? 0)) || String(a.id).localeCompare(String(b.id)));
}

/** Sitzzahl für eine Mehrheit */
export const majority = (total) => Math.floor(total / 2) + 1;

/**
 * Stimmen einer Fraktion auf ihre Sitze verteilen (Ja zuerst, dann Enthaltung, dann Nein), Summe = Sitze.
 * @param {number} seats @param {{yes: number, abstain?: number}} share Anteile 0…1
 * @returns {('y'|'a'|'n')[]}
 */
export function splitVotes(seats, { yes, abstain = 0 }) {
  const y = Math.max(0, Math.min(1, yes || 0)), ab = Math.max(0, Math.min(1 - y, abstain || 0));
  const raw = [y * seats, ab * seats, (1 - y - ab) * seats];
  const c = raw.map(Math.floor);
  let left = seats - c.reduce((a, b) => a + b, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { c[i]++; left--; } });
  return [...Array(c[0]).fill('y'), ...Array(c[1]).fill('a'), ...Array(c[2]).fill('n')];
}

const f = (x) => (Math.round(x * 100) / 100).toString();
const escA = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const VOTE_LABEL = { y: 'Ja', a: 'Enthaltung', n: 'Nein' };

/**
 * SVG des Halbrunds. parties in Sitzreihenfolge (hemiOrder). votes: je Partei-ID {yes, abstain} → Abstimmungsmodus
 * (Sitze in Ja/Nein/Enthaltung, Parteifarbe als Bogen außen); sonst Sitze in Parteifarbe.
 * @param {{id: string, short: string, color: string, seats: number, gov?: boolean}[]} parties
 * @param {{total: number, votes?: Record<string, {yes: number, abstain?: number}>|null, label?: string, anim?: boolean}} o
 */
/** Figur eines Sitzes (Symbol, Raster −1 … 1): Schultern erben die Füllung des <use>, der Kopf trägt den Hautton --sk */
const FIG = (id) => `<symbol id="${id}" viewBox="-1 -1 2 2" overflow="visible"><path d="M-.86 .98V.62Q-.86 .02 0 -.02Q.86 .02 .86 .62V.98Z"/><circle cy="-.5" r=".42" style="fill:var(--sk,#d9a57e)"/></symbol>`;

export function hemiSvg(parties, { total, votes = null, label = '', anim = false } = {}) {
  const W = 220, H = 122, cx = W / 2, cy = 112, R = 100;
  const { seats, r } = hemiSeats(total);
  const sr = Math.max(0.6, r * R * 1.12);
  const fid = votes ? 'vzf-v' : 'vzf-s';   // fest: gleicher Text bei gleichen Daten (patch zeichnet dann nicht neu)
  const out = [];
  const arcs = [];
  let i = 0;
  const counts = { y: 0, a: 0, n: 0 };
  for (const p of parties) {
    const vs = votes ? splitVotes(p.seats, votes[p.id] ?? { yes: 0.5 }) : null;
    const from = i;
    // Abstimmung: im Block der Fraktion Ja außen, Nein innen (saubere Trennlinie statt Sprenkeln)
    const blk = seats.slice(i, i + p.seats);
    const rank = new Map([...blk].sort((x, y) => y.row - x.row || y.a - x.a).map((s, k) => [s, k]));
    for (let k = 0; k < p.seats && i < seats.length; k++, i++) {
      const s = seats[i];
      const v = vs?.[rank.get(s)];
      if (v) counts[v]++;
      // Abstimmung: Übergang der Farbe der Reihe nach; Sitzverteilung: Figuren erscheinen von links nach rechts
      const d = anim ? ` style="--sk:${SKIN[(i * 7 + s.row * 3) % SKIN.length]};${votes ? 'transition' : 'animation'}-delay:${Math.round((i / seats.length) * 900)}ms"` : ` style="--sk:${SKIN[(i * 7 + s.row * 3) % SKIN.length]}"`;
      out.push(`<use class="vz-seat${v ? ` vz-v-${v}` : ''}${p.gov ? ' vz-gov' : ''}" href="#${fid}" x="${f(cx + s.x * R - sr)}" y="${f(cy + s.y * R - sr)}" width="${f(2 * sr)}" height="${f(2 * sr)}"${v ? '' : ` fill="${escA(p.color)}"`} data-p="${escA(p.id)}"${d}/>`);
    }
    if (i > from) {
      // Parteibogen außen: vom ersten bis zum letzten Sitz der Fraktion (Winkel)
      const a0 = Math.max(...seats.slice(from, i).map((s) => s.a)), a1 = Math.min(...seats.slice(from, i).map((s) => s.a));
      const ro = R + sr + 4;
      const pa = (a) => `${f(cx + Math.cos(a) * ro)} ${f(cy - Math.sin(a) * ro)}`;
      arcs.push(`<path class="vz-parc" d="M${pa(a0 + 0.004)} A${f(ro)} ${f(ro)} 0 0 1 ${pa(a1 - 0.004)}" stroke="${escA(p.color)}"><title>${escA(p.short)}: ${p.seats} Sitze</title></path>`);
    }
  }
  const need = majority(total);
  const top = cy - R - sr - 7;
  const sum = votes ? `${counts.y} Ja · ${counts.n} Nein${counts.a ? ` · ${counts.a} Enth.` : ''}` : `${total} Sitze`;
  const aria = label || (votes ? `Erwartete Abstimmung: ${sum}, Mehrheit ab ${need}` : `Sitzverteilung: ${parties.map((p) => `${p.short} ${p.seats}`).join(', ')}; Mehrheit ab ${need}`);
  return `<svg class="vz-hemi${votes ? ' vz-hemi-vote' : ''}${anim && !votes ? ' vz-hemi-in' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escA(aria)}" focusable="false">
    <defs>${FIG(fid)}</defs>${arcs.join('')}<g class="vz-seats">${out.join('')}</g>
    <line class="vz-maj" x1="${cx}" y1="${f(top)}" x2="${cx}" y2="${f(cy - R * 0.36)}"/>
    <text class="vz-hemi-n" x="${cx}" y="${cy - 12}">${votes ? `${counts.y}` : total}</text>
    <text class="vz-hemi-l" x="${cx}" y="${cy}">${votes ? `Ja · Mehrheit ab ${need}` : `Mehrheit ab ${need}`}</text>
  </svg>`;
}
