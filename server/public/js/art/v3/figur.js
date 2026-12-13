// Stufe 3: Menschen mit Haltung für die Hauptmotive. Gleiche Proportionen wie die Passanten (kit.person: Fuß bei 0,
// Scheitel bei 100 Einheiten = Körpergröße), aber mit frei gesetzten Händen: Stange halten, Schild hochhalten,
// Einkaufswagen schieben, Megafon an den Mund, Hand zum Gruß. Dazu Sitzende von hinten (Publikum, Ratstisch),
// Menschenreihen eines Protestzugs, Transparent zwischen zwei Stangen und Schilder auf Stöcken. Jede Figur steht auf
// dem Boden der Kulisse (Fußpunkt gemeldet) und meldet ihre Größe für die Größenprüfung.
import { mix, lighten, darken, n, P, R, C, E, Ln, O, clamp } from './core.js';
import { contact, castBox } from './core.js';
import { FONT } from '../cue.js';
import { head3, headStyle, SKIN3, HAIR3 } from './kopf.js';

export const COATS = ['#3b4a6b', '#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#2f2f35', '#b56d4a', '#5d7f9a', '#d8cfc0', '#8a8f96', '#2d5d8c', '#7a3b5e'];
export const SKIN = SKIN3;
export const HAIR = HAIR3;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** Kleidung und Haut einer Figur (deterministisch aus r) */
export function outfit(c, r, Z, o = {}) {
  const coat = c.air(c.shade(o.coat ?? r.pick([...COATS, c.pal.a1, c.pal.a3]), [0, 0, -1], 0.9), Z, 0.8);
  return { coat, pants: c.air(darken(r.pick(COATS), 0.4), Z, 0.8), skin: r.pick(SKIN), hair: r.pick(HAIR), vest: o.vest ?? null };
}

/**
 * Figur an Bildpunkt (x, y) mit Höhe h px. o: { coat, pants, skin, hair, back, dir, step, hands: [[ux, uy], …] (Ziel
 * der Hände in Einheiten relativ zum Fuß; ux nach rechts im Bild), lit, rim, vest (Warnweste), cap, labcoat (Kittel bis
 * zum Knie), glasses (Schutzbrille), glove (Farbe der Handschuhe), suit (Reinraumanzug mit Haube und Maske) }
 */
export function figure(c, x, y, h, o) {
  const s = h / 100, lite = c.lite && h < 40;
  const X = (u) => n(x + u * s), Y = (v) => n(y - v * s);
  const coat = o.coat, pants = o.pants, skin = o.skin, hair = o.hair, st = ((o.step ?? 0.5) * 2 - 1) * 0.8;
  let out = '';
  // Beine und Schuhe
  const leg = (ph, col) => `<path d="M${X(-4.5)} ${Y(48)}L${X(-4 + ph * 7)} ${Y(2)}h${n(6.5 * s)}L${X(4.5)} ${Y(48)}z" fill="${col}"/>`;
  out += leg(-st, darken(pants, 0.18)) + leg(st, pants);
  out += E(x + (-0.5 + st * 7 + 2.5) * s, y - 1.5 * s, 5 * s, 2.3 * s, '#2a2522') + E(x + (-0.5 - st * 7 + 2.5) * s, y - 1.5 * s, 5 * s, 2.3 * s, '#1e1a18');
  // Rumpf
  const coatF = lite ? coat : c.lgu([[0, lighten(coat, 0.12)], [1, darken(coat, 0.16)]], x + (o.lit ?? 1) * 10 * s, 0, x - (o.lit ?? 1) * 10 * s, 0);
  out += `<path d="M${X(-9)} ${Y(44)}Q${X(-10)} ${Y(70)} ${X(-7.5)} ${Y(80)}Q${X(0)} ${Y(84)} ${X(7.5)} ${Y(80)}Q${X(10)} ${Y(70)} ${X(9)} ${Y(44)}z" fill="${coatF}"/>`;
  // Laborkittel bzw. Reinraumanzug: Schoß bis zum Knie, vorn geschlitzt
  if (o.labcoat) out += `<path d="M${X(-9)} ${Y(46)}L${X(-10.5)} ${Y(27)}H${X(10.5)}L${X(9)} ${Y(46)}z" fill="${o.suit ? coat : darken(coat, 0.05)}"/>` + (lite || o.suit || o.back ? '' : `<path d="M${X(0)} ${Y(72)}V${Y(27.5)}" stroke="${darken(coat, 0.2)}" stroke-width="${n(0.8 * s)}"/>`);
  if (o.vest) out += `<path d="M${X(-8.5)} ${Y(50)}L${X(-7.5)} ${Y(77)}H${X(7.5)}L${X(8.5)} ${Y(50)}z" fill="${o.vest}"/>` + (lite ? '' : `<path d="M${X(-8.4)} ${Y(57)}H${X(8.4)}M${X(-8.2)} ${Y(64)}H${X(8.2)}" stroke="#f4f4ec" stroke-width="${n(1.6 * s)}" opacity=".85"/>`);
  // Hals, Kopf, Haare (Frisur aus Lage und Farben, ohne die Zufallsfolge der Szene zu verschieben)
  out += R(x - 1.8 * s, y - 86 * s, 3.6 * s, 4 * s, darken(skin, 0.15));
  const hk = headStyle(`${n(x)}|${n(y)}|${skin}|${hair}`);
  out += head3(x + (o.back ? 0 : 0.6 * (o.dir ?? 1)) * s, y - 92 * s, 6.6 * s, { skin, hair, style: o.cap ? 'kurz' : hk.style, grey: hk.grey, back: o.back, dir: o.dir ?? 1, lit: o.lit ?? 1, turn: o.turn, face: !lite });
  // Reinraum: Haube um den Kopf, Maske über Mund und Nase
  if (o.suit) {
    const hx = x + (o.back ? 0 : 0.6 * (o.dir ?? 1)) * s, hy = y - 92 * s;
    out += o.back ? C(hx, hy, 7.4 * s, coat) : `<path d="M${n(hx - 7.4 * s)} ${n(hy + 4 * s)}A${n(7.4 * s)} ${n(7.8 * s)} 0 1 1 ${n(hx + 7.4 * s)} ${n(hy + 4 * s)}V${n(hy + 7 * s)}H${n(hx + 4.6 * s)}V${n(hy - 1.6 * s)}H${n(hx - 4.6 * s)}V${n(hy + 7 * s)}H${n(hx - 7.4 * s)}z" fill="${coat}"/>` + R(hx - 4.4 * s, hy + 0.6 * s, 8.8 * s, 4.6 * s, '#e8f0f4');
  }
  // Schutzbrille (nur von vorn)
  if (o.glasses && !o.back && !lite) { const gx = x + 0.6 * (o.dir ?? 1) * s; out += `<rect x="${n(gx - 5.6 * s)}" y="${n(y - 94.6 * s)}" width="${n(11.2 * s)}" height="${n(2.9 * s)}" rx="${n(1.2 * s)}" fill="#cfe8f4" fill-opacity=".45" stroke="#5a6a78" stroke-width="${n(0.6 * s)}"/>`; }
  if (o.cap) out += `<path d="M${X(-6.6)} ${Y(95)}Q${X(0)} ${Y(103)} ${X(6.6)} ${Y(95)}z" fill="${o.cap}"/>` + R(x - 7.5 * s, y - 95.5 * s, 15 * s, 1.4 * s, darken(o.cap, 0.25));
  // Arme: Schulter → Ellbogen → Hand (Ziel), Ellbogen nach außen und unten geknickt
  const hands = o.hands ?? [[-11, 49], [11, 49]];
  const armW = 5.2 * s;
  for (let i = 0; i < 2; i++) {
    const sx = i ? 7 : -7, sy = 78.5, t = hands[i] ?? [i ? 11 : -11, 49];
    let dx = t[0] - sx, dy = t[1] - sy;
    const d = Math.hypot(dx, dy), L = 31;
    if (d > L) { dx *= L / d; dy *= L / d; }
    const hx = sx + dx, hy = sy + dy, half = Math.sqrt(Math.max(0, (L / 2) ** 2 - (d / 2) ** 2));
    // Knick senkrecht zur Verbindung, nach außen (Seite der Schulter)
    const nx = -dy / (Math.hypot(dx, dy) || 1), ny = dx / (Math.hypot(dx, dy) || 1), sg = (nx * Math.sign(sx) >= 0 ? 1 : -1);
    const ex = sx + dx / 2 + nx * half * sg, ey = sy + dy / 2 + ny * half * sg;
    const col = i ? coat : darken(coat, 0.18);
    out += `<path d="M${X(sx)} ${Y(sy)}L${X(ex)} ${Y(ey)}L${X(hx)} ${Y(hy)}" stroke="${col}" stroke-width="${n(armW)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    out += C(x + hx * s, y - hy * s, 2.5 * s, o.glove ?? skin);
  }
  if (!lite) out += `<path d="M${X(-4.5)} ${Y(81)}L${X(0)} ${Y(73)}L${X(4.5)} ${Y(81)}z" fill="${o.scarf ?? darken(coat, 0.3)}"/>`;
  if (!lite && o.rim) {
    const lx = o.lit ?? 1;
    out += `<path d="M${n(x + lx * 9.4 * s)} ${Y(46)}Q${n(x + lx * 10.4 * s)} ${Y(70)} ${n(x + lx * 7.4 * s)} ${Y(79)}" stroke="${o.rim}" stroke-width="${n(1.3 * s)}" fill="none" opacity=".65"/>`;
  }
  return out;
}

/**
 * Figur in der Welt: steht bei (X, Z) auf dem Boden der Kulisse, Größe hm (m), Hände relativ in Einheiten.
 * Liefert SVG; Schatten gehen in die Schattenebene.
 */
export function standing(c, X, Z, r, o = {}) {
  const Y = o.Y ?? c.ground(X, Z);
  c.foot(o.name ?? 'Mensch', X, Y, Z);
  const hm = o.hm ?? r.range(1.64, 1.84);
  c.dim('Mensch', X, Y, Z, Y + hm);
  const [x, y] = c.p(X, Y, Z), h = c.sx(hm, Z);
  if (h < 3) return '';
  if (o.shadow !== false) c.shadowOn(contact(c, X, Y, Z, 0.7, 0.5, 0.36) + castBox(c, X - 0.25, X + 0.25, Z - 0.15, Z + 0.15, hm, Y));
  const f = outfit(c, r, Z, o);
  return figure(c, x, y, h, { ...f, ...o, coat: f.coat, lit: c.side, rim: c.T.night ? '#ffd9a0' : c.T.sunCol ?? '#f4f6fa', step: o.step ?? r(), back: o.back ?? false, scarf: c.T.snow ? r.pick(['#b8413c', '#2f6e5e', '#c98a2b']) : undefined });
}

/**
 * Sitzende von hinten (Publikum, Ratstisch, Handelstisch): Rücken mit Schultern, Oberarme, Hinterkopf mit Frisur.
 * y = Höhe der Sitzfläche im Bild, h = Körpergröße px (sitzend reicht der Kopf bis ~0,52 h über die Sitzfläche).
 * o: { chair: 'office' (Bürostuhl mit Lehne vor dem Rücken, Säule und Fußkreuz), pose: 'tippen' | 'telefon' | 'zurueck'
 * (zurückgelehnt) | 'zeigen' | 'drehen' (Kopf halb zur Seite) | 'ruhig' }
 */
export function seatedBack(c, x, y, h, r, Z, o = {}) {
  const c0 = r.pick([...COATS, c.pal.a1]);
  const s = h / 100, coat = c.air(c.shade(o.coat ?? c0, [0, 0, -1], 0.9), Z ?? 8, 0.6), hair = r.pick(HAIR), skin = r.pick(SKIN);
  const lite = c.lite && h < 40, lit = c.side ?? 1, pose = o.pose ?? 'ruhig';
  const lean = pose === 'zurueck' ? 3 * (r.chance(0.5) ? 1 : -1) : 0, sink = pose === 'zurueck' ? 2.5 : 0;
  const X = (u, v = 0) => n(x + (u + lean * (v / 40)) * s), Y = (v) => n(y - (v - (v > 10 ? sink : 0)) * s);
  const sl = c.air(darken(coat, 0.2), Z ?? 8, 0.4), hi = lighten(coat, 0.16);
  let out = '';
  // Oberarme: hinter dem Rumpf (Tippen: Ellbogen seitlich), Telefon: Hand am Ohr, Zeigen: Arm nach vorn oben
  const arm = (d) => `<path d="${d}" stroke="${sl}" stroke-width="${n(5 * s)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  const side = r.chance(0.5) ? 1 : -1;
  if (!lite) {
    if (pose === 'tippen' || pose === 'drehen' || pose === 'ruhig') out += arm(`M${X(-10.5, 33)} ${Y(33)}L${X(-14, 18)} ${Y(18)}L${X(-8, 13)} ${Y(13)}`) + arm(`M${X(10.5, 33)} ${Y(33)}L${X(14, 18)} ${Y(18)}L${X(8, 13)} ${Y(13)}`);
    else if (pose === 'zurueck') out += arm(`M${X(-10.5, 33)} ${Y(33)}L${X(-15, 40)} ${Y(40)}L${X(-6, 50)} ${Y(50)}`) + arm(`M${X(10.5, 33)} ${Y(33)}L${X(15, 40)} ${Y(40)}L${X(6, 50)} ${Y(50)}`);
    else if (pose === 'kopf' || pose === 'jubel') { /* Arme vor dem Rumpf, siehe unten */ }
    else out += arm(`M${X(-side * 10.5, 33)} ${Y(33)}L${X(-side * 14, 18)} ${Y(18)}L${X(-side * 8, 13)} ${Y(13)}`);
  }
  // Rumpf: Schultern, Rücken zur Taille hin schmaler, Naht und Lichtkante
  out += `<path d="M${X(-9.5, 0)} ${Y(0)}Q${X(-11, 20)} ${Y(20)} ${X(-12.5, 33)} ${Y(33)}Q${X(-11.5, 38.5)} ${Y(38.5)} ${X(-5, 39.5)} ${Y(39.5)}H${X(5, 39.5)}Q${X(11.5, 38.5)} ${Y(38.5)} ${X(12.5, 33)} ${Y(33)}Q${X(11, 20)} ${Y(20)} ${X(9.5, 0)} ${Y(0)}z" fill="${coat}"/>`;
  if (!lite) {
    out += `<path d="M${X(lit * 12, 33)} ${Y(33)}Q${X(lit * 11, 20)} ${Y(20)} ${X(lit * 9.6, 2)} ${Y(2)}" stroke="${hi}" stroke-width="${n(1.4 * s)}" fill="none" opacity=".7"/>`
      + `<path d="M${X(-lit * 12.4, 33)} ${Y(33)}Q${X(-lit * 11, 20)} ${Y(20)} ${X(-lit * 9.4, 0)} ${Y(0)}L${X(-lit * 6, 0)} ${Y(0)}Q${X(-lit * 8, 20)} ${Y(20)} ${X(-lit * 9, 34)} ${Y(34)}z" fill="#000" opacity=".12"/>`
      + `<path d="M${X(0, 38)} ${Y(38)}V${Y(4)}" stroke="${darken(coat, 0.25)}" stroke-width="${n(0.7 * s)}" opacity=".5"/>`
      + `<path d="M${X(-3.4, 40)} ${Y(40)}L${X(0, 37)} ${Y(37)}L${X(3.4, 40)} ${Y(40)}z" fill="${r.pick(['#f2f0ea', '#dfe9f5', lighten(coat, 0.4)])}"/>`;
  }
  // Telefon am Ohr / zeigende Hand (vor dem Rumpf)
  const hx = x + (lean * 1.25 + side * 6) * s, hy = y - (47 - sink) * s;
  if (!lite && pose === 'telefon') out += arm(`M${X(side * 10.5, 33)} ${Y(33)}L${X(side * 14, 34)} ${Y(34)}L${n(hx + side * 1.5 * s)} ${n(hy + 2 * s)}`) + R(hx + side * 0.5 * s - 1.4 * s, hy - 3.5 * s, 2.8 * s, 6.5 * s, '#1d1f26') + C(hx + side * 1.8 * s, hy + 2.6 * s, 2.3 * s, skin);
  if (!lite && pose === 'zeigen') out += arm(`M${X(side * 10.5, 33)} ${Y(33)}L${X(side * 16, 46)} ${Y(46)}L${X(side * 18, 60)} ${Y(60)}`) + C(x + (lean + side * 18.4) * s, y - (61.5 - sink) * s, 2.4 * s, skin)
    // Telefon bzw. Aufnahmegerät in der gehobenen Hand (Pressekonferenz)
    + (o.phone ? R(x + (lean + side * 18.4 - 2.2) * s, y - (68.5 - sink) * s, 4.4 * s, 7.5 * s, '#15171c') + R(x + (lean + side * 18.4 - 1.6) * s, y - (67.8 - sink) * s, 3.2 * s, 5.6 * s, '#3a5a8a', O(0.8)) : '');
  // Hals und Kopf
  const cx = x + lean * 1.1 * s, cy = y - (48 - sink) * s;
  out += R(cx - 2.4 * s, y - (44 - sink) * s, 4.8 * s, 5.5 * s, darken(skin, 0.2));
  const hk = headStyle(`${n(x)}|${n(y)}|${hair}|${skin}`);
  const ho = { skin, hair, style: hk.style, grey: hk.grey, back: true, lit, turn: pose === 'drehen' || pose === 'telefon' ? (pose === 'telefon' ? side : (hk.k % 2 ? 1 : -1)) : 0 };
  let hs = head3(cx, cy, 6.6 * s, ho);
  // Headset: Bügel über den Scheitel, Hörmuschel am Ohr
  if (o.headset && !lite) hs += `<path d="M${n(cx - 6.9 * s)} ${n(cy + 0.5 * s)}C${n(cx - 7.4 * s)} ${n(cy - 9.6 * s)} ${n(cx + 7.4 * s)} ${n(cy - 9.6 * s)} ${n(cx + 6.9 * s)} ${n(cy + 0.5 * s)}" stroke="#1d1f26" stroke-width="${n(1.1 * s)}" fill="none"/>` + E(cx - 6.8 * s, cy + 0.6 * s, 1.5 * s, 2.2 * s, '#1d1f26') + E(cx + 6.8 * s, cy + 0.6 * s, 1.5 * s, 2.2 * s, '#1d1f26');
  out += hs;
  if (o.onHead) o.onHead(cx, cy, 6.6 * s, hs);
  // Hände am Kopf (Krise) bzw. Arme hoch (Jubel): vor dem Rumpf, Ellbogen nach außen
  if (!lite && pose === 'kopf') out += arm(`M${X(-10.5, 33)} ${Y(33)}L${X(-15.5, 45)} ${Y(45)}L${n(cx - 5 * s)} ${n(cy - 2 * s)}`) + arm(`M${X(10.5, 33)} ${Y(33)}L${X(15.5, 45)} ${Y(45)}L${n(cx + 5 * s)} ${n(cy - 2 * s)}`) + C(cx - 5 * s, cy - 2.5 * s, 2.4 * s, skin) + C(cx + 5 * s, cy - 2.5 * s, 2.4 * s, skin);
  if (!lite && pose === 'jubel') out += arm(`M${X(-10.5, 33)} ${Y(33)}L${X(-16, 50)} ${Y(50)}L${X(-13, 68)} ${Y(68)}`) + arm(`M${X(10.5, 33)} ${Y(33)}L${X(16, 50)} ${Y(50)}L${X(13, 68)} ${Y(68)}`) + C(x + (lean - 13) * s, y - (69.5 - sink) * s, 2.5 * s, skin) + C(x + (lean + 13) * s, y - (69.5 - sink) * s, 2.5 * s, skin);
  // Bürostuhl: Lehne vor dem unteren Rücken, Sitzkante, Gasfeder, Fußkreuz mit Rollen
  if (o.chair === 'office') {
    const ch = c.air('#262a33', Z ?? 8, 0.5), chh = lighten(ch, 0.18), w = 7.6;
    out += `<path d="M${X(-w, 24)} ${Y(24)}Q${X(0, 26.5)} ${Y(26.5)} ${X(w, 24)} ${Y(24)}L${X(w - 0.8, 9)} ${Y(9)}Q${X(0, 6.5)} ${Y(6.5)} ${X(-w + 0.8, 9)} ${Y(9)}z" fill="${ch}"/>`;
    if (!lite) out += `<path d="M${X(-w + 1, 23.4)} ${Y(23.4)}Q${X(0, 25.8)} ${Y(25.8)} ${X(w - 1, 23.4)} ${Y(23.4)}" stroke="${chh}" stroke-width="${n(1 * s)}" fill="none" opacity=".7"/>`;
    // Sakko über der Lehne: hängt über die Oberkante, Kragen und Revers
    if (o.jacket) out += `<path d="M${X(-w - 0.8, 25)} ${Y(25.5)}Q${X(0, 28)} ${Y(28)} ${X(w + 0.8, 25)} ${Y(25.5)}L${X(w + 1.4, 8)} ${Y(8)}H${X(-w - 1.4, 8)}z" fill="${o.jacket}"/>` + (lite ? '' : `<path d="M${X(-3, 26.5)} ${Y(26.5)}L${X(0, 19)} ${Y(19)}L${X(3, 26.5)} ${Y(26.5)}" stroke="${darken(o.jacket, 0.35)}" stroke-width="${n(0.8 * s)}" fill="none"/>`);
    out += R(x - 1.6 * s, y - 6 * s, 3.2 * s, 6 * s, darken(ch, 0.2)) + R(x - 11.5 * s, y - 0.5 * s, 23 * s, 3.4 * s, ch);
    out += R(x - 1.1 * s, y + 3 * s, 2.2 * s, 17 * s, '#5a5e66');
    if (!lite) {
      const fy = y + 23.5 * s;
      out += `<path d="M${n(x)} ${n(y + 20 * s)}L${n(x - 12 * s)} ${n(fy)}M${n(x)} ${n(y + 20 * s)}L${n(x + 12 * s)} ${n(fy)}M${n(x)} ${n(y + 20 * s)}L${n(x - 5 * s)} ${n(fy + 1.6 * s)}M${n(x)} ${n(y + 20 * s)}L${n(x + 5 * s)} ${n(fy + 1.6 * s)}" stroke="${ch}" stroke-width="${n(1.8 * s)}" stroke-linecap="round"/>`;
      for (const [dx, dy] of [[-12, 0], [12, 0], [-5, 1.6], [5, 1.6]]) out += C(x + dx * s, fy + (dy + 1.2) * s, 1.3 * s, '#15171c');
    }
  }
  return out;
}

/** Händlerin oder Händler am Tisch (von hinten): Pose aus r, Bürostuhl. Sitzhöhe 0,46 m bei Tiefe Z. */
export function deskWorker(c, X, Z, r, o = {}) {
  c.foot('Stuhl', X, 0, Z);
  const pose = o.pose ?? r.weighted([['tippen', 5], ['telefon', 1.6], ['zurueck', 1.2], ['drehen', 1.6], ['zeigen', 0.6]]);
  const [x, y] = c.p(X, 0.46, Z);
  return seatedBack(c, x, y, c.sx(r.range(1.62, 1.84), Z), r, Z, { chair: 'office', pose });
}

/** Schild auf einem Stock, von einer Hand gehalten: Stockfuß in der Hand, Tafel oben (Bildpunkte) */
export function placard(c, hx, hy, top, w, col, text = '') {
  const bw = w, bh = w * 0.7;
  let s = Ln(`M${n(hx)} ${n(hy + 2)}V${n(top + bh * 0.5)}`, '#6a5038', Math.max(0.8, w * 0.06));
  s += R(hx - bw / 2, top - bh * 0.1, bw, bh, col) + R(hx - bw / 2, top - bh * 0.1, bw, Math.max(0.6, bh * 0.08), lighten(col, 0.3), O(0.7));
  if (text && bw > 26) s += `<text x="${n(hx)}" y="${n(top + bh * 0.5)}" text-anchor="middle" font-size="${n(Math.min(bh * 0.42, (bw * 1.6) / Math.max(4, text.length)))}" font-weight="800" ${FONT} fill="#1d2433">${esc(text)}</text>`;
  else if (bw > 8) s += Ln(`M${n(hx - bw * 0.3)} ${n(top + bh * 0.25)}h${n(bw * 0.6)}M${n(hx - bw * 0.3)} ${n(top + bh * 0.45)}h${n(bw * 0.45)}`, darken(col, 0.45), Math.max(0.6, bh * 0.08), O(0.7));
  return s;
}

/**
 * Transparent zwischen zwei Stangen: Tuch in Weltkoordinaten (x0…x1 bei Tiefe Z, Unterkante y0, Oberkante y1 über dem
 * Boden Y), Stangen von yLow (in den Händen der Träger) bis über das Tuch. Text: feste Losung (nie Schlagzeile).
 */
export function banner3(c, x0, x1, Z, Y, y0, y1, col, text) {
  const a = c.p(x0, Y + y1, Z), b = c.p(x1, Y + y0, Z), pole = Math.max(1, c.sx(0.05, Z));
  const w = b[0] - a[0], h = b[1] - a[1];
  let s = '';
  for (const X of [x0, x1]) { const p0 = c.p(X, Y + 0.55, Z), p1 = c.p(X, Y + y1 + 0.25, Z); s += Ln(`M${n(p0[0])} ${n(p0[1])}V${n(p1[1])}`, c.air('#5a4630', Z, 0.6), pole); }
  const sag = h * 0.1;
  const d = `M${n(a[0])} ${n(a[1])}q${n(w / 2)} ${n(sag)} ${n(w)} 0v${n(h)}q${n(-w / 2)} ${n(sag * 0.6)} ${n(-w)} 0z`;
  const cc = c.air(c.shade(col, [0, 0, -1]), Z, 0.6);
  s += P(d, cc) + P(d, c.lgu([[0, '#000', 0.1], [0.3, '#fff', 0.08], [0.55, '#000', 0.12], [0.8, '#fff', 0.06], [1, '#000', 0.12]], a[0], 0, b[0], 0));
  s += Ln(`M${n(a[0])} ${n(a[1] + h * 0.07)}q${n(w / 2)} ${n(sag)} ${n(w)} 0M${n(a[0])} ${n(b[1] - h * 0.07)}q${n(w / 2)} ${n(sag * 0.6)} ${n(w)} 0`, darken(cc, 0.3), Math.max(0.5, h * 0.03), O(0.6));
  if (text) {
    const t = String(text).toUpperCase(), fs = Math.min(h * 0.52, (w * 1.5) / Math.max(6, t.length));
    if (fs > 3) s += `<text x="${n(a[0] + w / 2)}" y="${n(a[1] + h * 0.5 + sag * 0.5 + fs * 0.36)}" text-anchor="middle" font-size="${n(fs)}" font-weight="800" ${FONT} fill="#ffffff" letter-spacing=".03em">${esc(t)}</text>`;
  }
  return s;
}

/**
 * Protestgruppe: Reihen von Menschen (vorn ausgearbeitet, hinten dichter), einige mit Schildern, vorn ein Transparent
 * mit zwei Trägern. Ort: Mitte X, vorderste Reihe bei Z, Breite wm (m), Tiefe dm (m). Liefert Zeichenaufträge {z, f}.
 * o: { slogan, banner (Farbe), dir (Gehrichtung −1/1 oder 0 = stehen, zur Kamera), back (Rückenansicht), signs (Anteil) }
 */
export function protest(c, X, Z, wm, dm, r, o = {}) {
  const items = [];
  const signCols = ['#f4efe2', '#ffd75a', '#e8e2d0', '#ffffff', '#f2c4b0', '#cfe4f0'];
  const rows = Math.max(2, Math.round(dm / 1.1));
  for (let j = rows - 1; j >= 0; j--) {
    const z = Z + 0.6 + j * (dm / rows);
    const k = Math.max(3, Math.round(wm / (j === 0 ? 1.0 : 0.85)));
    for (let i = 0; i < k; i++) {
      const xx = X - wm / 2 + ((i + 0.5) * wm) / k + r.range(-0.22, 0.22), zz = z + r.range(-0.25, 0.25), rr = r.fork(`p${j}-${i}`);
      const sign = rr.chance(o.signs ?? 0.28);
      const fist = !sign && rr.chance(0.12);
      items.push({ z: zz, f: () => {
        const Y = c.ground(xx, zz);
        const hm = rr.range(1.62, 1.86), [px, py] = c.p(xx, Y, zz), h = c.sx(hm, zz), s = h / 100;
        let hands, extra = '';
        if (sign) {
          const side = rr.sign();
          hands = side > 0 ? [[-9, 52], [5, 112]] : [[-5, 112], [9, 52]];
          const hx = px + side * 5 * s, hy = py - 112 * s, top = py - (rr.range(2.3, 2.55) / hm) * 100 * s;
          extra = (z2) => placard(c, hx, hy, top, c.sx(rr.range(0.55, 0.75), z2), c.air(rr.pick(signCols), z2, 0.6));
        } else if (fist) hands = rr.chance(0.5) ? [[-12, 50], [9, 118]] : [[-9, 118], [12, 50]];
        let s2 = standing(c, xx, zz, rr, { hm, hands, back: o.back ?? false, dir: o.dir || rr.sign(), step: o.dir ? rr() : 0.5, name: 'Demonstrant', vest: o.vest && rr.chance(0.6) ? c.air('#e8d22a', zz, 0.5) : null });
        if (extra) s2 += extra(zz);
        return s2;
      } });
    }
  }
  if (o.banner) {
    // Transparent vor der ersten Reihe, getragen von zwei Menschen direkt dahinter
    const bw = Math.min(wm * 0.7, r.range(3.6, 5)), bx0 = X - bw / 2 + r.range(-0.4, 0.4), bx1 = bx0 + bw, bz = Z + 0.2;
    items.push({ z: bz - 0.05, f: () => {
      const Y = c.ground((bx0 + bx1) / 2, bz);
      c.foot('Transparentträger', bx0, c.ground(bx0, bz + 0.25), bz + 0.25);
      c.foot('Transparentträger', bx1, c.ground(bx1, bz + 0.25), bz + 0.25);
      c.dim('Transparent', (bx0 + bx1) / 2, Y, bz, Y + 1.55);
      let s = '';
      for (const [xx, sd] of [[bx0, -1], [bx1, 1]]) {
        const rr = r.fork(`tr${sd}`), hm = rr.range(1.66, 1.84), u = (m) => (m / hm) * 100;
        // Hände an der Stange (außen) und am Tuchrand
        const hands = sd < 0 ? [[-2, u(1.25)], [3, u(1.0)]] : [[-3, u(1.0)], [2, u(1.25)]];
        s += standing(c, xx + sd * 0.12, bz + 0.25, rr, { hm, hands, back: o.back ?? false, dir: -sd, step: 0.5, name: 'Transparentträger', shadow: true });
      }
      return s + banner3(c, bx0, bx1, bz, Y, 0.72, 1.5, o.banner, o.slogan);
    } });
  }
  return items;
}
